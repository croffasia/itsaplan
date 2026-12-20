import { Elysia, t } from 'elysia';
import { getJobSettings } from '@repo/db';
import { setTimeout as sleep } from 'node:timers/promises';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { requireUser } from '#shared/access';
import { noContent, sseFrame, sseResponse } from '#shared/http';
import { HttpError, storable } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import {
  assertChatEnabled,
  getAgentInProject,
  isTriggerableBy,
  type AiAgentRow,
} from '../core/service';
import { runnerAuth } from '../runner-auth';
import { homeChatGuard } from '../home-chat';
import {
  ChatAckResponse,
  ChatEventsResponse,
  ClaimChatResponse,
  SendChatResponse,
  projectAgentParams,
  chatEventsBody,
  chatEventsQuery,
  chatHeartbeatBody,
  chatMessageParams,
  chatResultBody,
  homeAgentParams,
  homeChatMessageParams,
  runnerMessageParams,
  sendChatBody,
  type AgUiEventBody,
  type ChatMessageStatus,
} from './model';
import {
  appendEvents,
  cancelMessage,
  claimNextMessage,
  finishMessage,
  heartbeatMessage,
  readEvents,
  sendMessage,
  setThreadSession,
} from './service';

// Chatting with an external agent: the member's side (send a message, follow the
// answer) and the runner's side (take the next answer to produce, report AG-UI events,
// close it). The answer comes from the operator's machine, so the two sides only ever
// meet in the database.

// How long one stream stays open with nothing arriving before it ends and lets the
// browser reconnect. An answer may legitimately wait a long time for a runner to come
// online, so this is a bound on the connection, not on the answer.
const STREAM_MAX_MS = 30 * 60_000;

// The agent this route acts on, or a 404. Only an external agent has a chat feed: an
// internal one is run in-process by /run and /run/stream.
async function requireExternalAgent(agentId: number, projectId: number) {
  return assertExternal(await getAgentInProject(agentId, projectId));
}

function assertExternal(agent: AiAgentRow | null): AiAgentRow {
  if (!agent) throw new HttpError(404, 'Agent not found');
  if (agent.kind !== 'external') {
    throw new HttpError(400, 'Only external agents are chatted with through the runner feed');
  }
  return agent;
}

// Queues the caller's message for the agent: a chat turned off, and an agent that takes
// tasks only from its owner, refuse it.
async function sendChat(
  agent: AiAgentRow,
  userId: string,
  body: { prompt: string; threadId?: string },
) {
  assertChatEnabled(agent);
  if (!isTriggerableBy(agent, userId)) {
    throw new HttpError(403, 'This agent only takes tasks from its owner');
  }
  const sent = await sendMessage({
    agentId: agent.id,
    userId,
    prompt: body.prompt,
    threadId: body.threadId,
  });
  if (!sent) throw new HttpError(404, 'Thread not found');
  return sent;
}

export const agentChatRoutes = new Elysia({ name: 'agent-chat', detail: { tags: ['Agent Chat'] } })
  .use(authContext)
  .use(guards)
  .use(runnerAuth)

  .post(
    '/projects/:projectKey/ai-agents/:agentId/chat',
    async ({ params, project, body, user }) =>
      sendChat(await requireExternalAgent(params.agentId, project.id), requireUser(user).id, body),
    {
      body: sendChatBody,
      params: projectAgentParams,
      permission: ['ai_agents', 'read'],
      response: { 200: SendChatResponse, ...commonErrors },
      detail: {
        summary: 'Send a chat message',
        description:
          "Queue a message for an external agent's runner and return the answer it will " +
          'produce. Follow the answer with the stream endpoint. An agent with chat turned ' +
          'off returns 403.',
      },
    },
  )

  // The answer's events after `after`, as plain JSON. What the stream serves, for a
  // client that reconnects and for one that would rather poll.
  .get(
    '/projects/:projectKey/ai-agents/:agentId/chat/:messageId/events',
    async ({ params, project, query, user }) => {
      const caller = requireUser(user);
      await requireExternalAgent(params.agentId, project.id);
      const page = await readEvents(params.messageId, params.agentId, caller.id, query.after);
      if (!page) throw new HttpError(404, 'Message not found');
      return page;
    },
    {
      params: chatMessageParams,
      query: chatEventsQuery,
      permission: ['ai_agents', 'read'],
      response: { 200: ChatEventsResponse, ...commonErrors },
      detail: { summary: 'Read answer events' },
    },
  )

  // The same events as Server-Sent Events, one `data:` line per JSON-encoded AG-UI
  // event, as the runner reports them. The connection is held open while the answer is
  // still being produced — including before a runner has taken it, which is what lets
  // the chat show that it is waiting.
  .get(
    '/projects/:projectKey/ai-agents/:agentId/chat/:messageId/stream',
    async ({ params, project, query, user, request }) => {
      const caller = requireUser(user);
      await requireExternalAgent(params.agentId, project.id);
      // Checked before the stream starts, so an unknown answer is a 404 rather than a
      // stream that ends immediately.
      const after = query.after ?? 0;
      if (!(await readEvents(params.messageId, params.agentId, caller.id, after))) {
        throw new HttpError(404, 'Message not found');
      }
      return sseResponse(
        streamChatEvents(params.messageId, params.agentId, caller.id, after, request.signal),
      );
    },
    {
      params: chatMessageParams,
      query: chatEventsQuery,
      permission: ['ai_agents', 'read'],
      response: {
        // The success body is an SSE stream returned as a raw Response, so it is not a
        // JSON shape the validator can describe.
        200: t.Any(),
        ...commonErrors,
      },
      detail: { summary: 'Stream an answer' },
    },
  )

  // Stops the answer being produced. The runner learns of it on its next report and
  // kills the command; what the agent wrote before it stays in the transcript.
  .post(
    '/projects/:projectKey/ai-agents/:agentId/chat/:messageId/cancel',
    async ({ params, project, user }) => {
      const caller = requireUser(user);
      const agent = await requireExternalAgent(params.agentId, project.id);
      if (!isTriggerableBy(agent, caller.id)) {
        throw new HttpError(403, 'This agent only takes tasks from its owner');
      }
      const ok = await cancelMessage(params.messageId, params.agentId, caller.id);
      if (!ok) throw new HttpError(404, 'Message not found');
      return noContent();
    },
    {
      params: chatMessageParams,
      permission: ['ai_agents', 'read'],
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Stop an answer',
        description:
          'Stop the answer being produced for this message. Terminal: it is not claimed ' +
          'again and not retried.',
      },
    },
  )

  // The same for a chat held outside any project, from the home page (homeChatGuard).
  .use(homeChatGuard)
  .post(
    '/ai-agents/:agentId/chat',
    async ({ chatAgent, body, user }) =>
      sendChat(assertExternal(chatAgent), requireUser(user).id, body),
    {
      body: sendChatBody,
      params: homeAgentParams,
      homeChat: true,
      response: { 200: SendChatResponse, ...commonErrors },
      detail: { summary: 'Send a chat message outside a project' },
    },
  )

  .get(
    '/ai-agents/:agentId/chat/:messageId/stream',
    async ({ params, chatAgent, query, user, request }) => {
      const caller = requireUser(user);
      assertExternal(chatAgent);
      const after = query.after ?? 0;
      if (!(await readEvents(params.messageId, params.agentId, caller.id, after))) {
        throw new HttpError(404, 'Message not found');
      }
      return sseResponse(
        streamChatEvents(params.messageId, params.agentId, caller.id, after, request.signal),
      );
    },
    {
      params: homeChatMessageParams,
      query: chatEventsQuery,
      homeChat: true,
      response: { 200: t.Any(), ...commonErrors },
      detail: { summary: 'Stream an answer outside a project' },
    },
  )

  .post(
    '/ai-agents/:agentId/chat/:messageId/cancel',
    async ({ params, chatAgent, user }) => {
      const caller = requireUser(user);
      const agent = assertExternal(chatAgent);
      if (!isTriggerableBy(agent, caller.id)) {
        throw new HttpError(403, 'This agent only takes tasks from its owner');
      }
      if (!(await cancelMessage(params.messageId, params.agentId, caller.id))) {
        throw new HttpError(404, 'Message not found');
      }
      return noContent();
    },
    {
      params: homeChatMessageParams,
      homeChat: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Stop an answer outside a project' },
    },
  )

  .post('/agent-chats/claim', async ({ agent }) => ({ message: await claimNextMessage(agent) }), {
    runnerAgent: true,
    response: { 200: ClaimChatResponse, ...errors(401, 403, 409) },
    detail: {
      summary: 'Claim the next chat message',
      description:
        "Take the calling agent's next chat message to answer. The call waits for one " +
        'and returns message: null when none arrives. It is leased: report events, ' +
        'heartbeats, or a result, otherwise it is handed out again. 409 for an agent ' +
        'with an invocation URL, whose messages are sent to that URL.',
    },
  })

  .post(
    '/agent-chats/:messageId/events',
    async ({ agent, params, body: raw }) => {
      const body = storable(raw);
      const ack = await appendEvents(agent.id, params.messageId, body);
      if (!ack) throw new HttpError(404, 'Message not found');
      if (body.sessionId) await setThreadSession(agent.id, params.messageId, body.sessionId);
      return ack;
    },
    {
      runnerAgent: true,
      params: runnerMessageParams,
      body: chatEventsBody,
      response: { 200: ChatAckResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Report answer events',
        description:
          'Append AG-UI events to a claimed answer: text deltas, tool calls, run ' +
          'lifecycle. Reporting also extends the lease, and binds the thread to the ' +
          'session when `sessionId` is given. Answers `canceled` when the member stopped ' +
          'the answer: kill the command and stop reporting. 409 for an offset past the ' +
          'events stored.',
      },
    },
  )

  .post(
    '/agent-chats/:messageId/heartbeat',
    async ({ agent, params, body }) => {
      const ack = await heartbeatMessage(agent.id, params.messageId, body?.attempt);
      if (!ack) throw new HttpError(404, 'Message not found');
      return ack;
    },
    {
      runnerAgent: true,
      params: runnerMessageParams,
      body: chatHeartbeatBody,
      response: { 200: ChatAckResponse, ...commonErrors },
      detail: {
        summary: 'Extend an answer lease',
        description:
          'Keep a claimed answer leased while the runner is still working on it. Answers ' +
          '`canceled` when the member stopped the answer, which is how a runner writing ' +
          'nothing learns of it.',
      },
    },
  )

  .post(
    '/agent-chats/:messageId/result',
    async ({ agent, params, body }) => {
      const ok = await finishMessage(agent.id, params.messageId, storable(body));
      if (!ok) throw new HttpError(404, 'Message not found');
      return noContent();
    },
    {
      runnerAgent: true,
      params: runnerMessageParams,
      body: chatResultBody,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Finish an answer',
        description: 'Close a claimed answer as success or failed. A failure is not retried.',
      },
    },
  );

// The frames one stream sends: every event stored for the answer, in order, and then
// whatever arrives while it is still being produced. Each frame carries the event's id,
// which a client that reconnects passes back as `after` to resume where it stopped.
//
// The answer always ends on RUN_FINISHED or RUN_ERROR, synthesized when the runner
// reported neither, so a stream that closes without one means the connection dropped
// rather than the answer ending. A caller that drops the connection stops the reads: while
// the answer is quiet nothing is written, so nothing else would notice.
async function* streamChatEvents(
  messageId: number,
  agentId: number,
  userId: string,
  after: number,
  signal: AbortSignal,
): AsyncGenerator<string> {
  const until = Date.now() + STREAM_MAX_MS;
  const { streamPollMs } = (await getJobSettings()).agentChat;
  let cursor = after;
  let ended = false;
  for (;;) {
    const page = await readEvents(messageId, agentId, userId, cursor);
    if (!page) return;
    for (const item of page.items) {
      if (item.event.type === 'RUN_ERROR' || item.event.type === 'RUN_FINISHED') ended = true;
      yield sseFrame(item.event, item.id);
    }
    if (page.nextCursor != null) cursor = page.nextCursor;
    // More is already stored than one read hands out: take it before deciding the
    // answer is over or waiting for the next tick.
    if (page.hasMore) continue;
    if (page.status !== 'pending' && page.status !== 'streaming') {
      if (!ended) yield sseFrame(terminalEvent(page.status, page.error), cursor);
      return;
    }
    if (signal.aborted || Date.now() >= until) return;
    await sleep(streamPollMs);
  }
}

// A stopped answer ends the stream the same way a finished one does: the stop was asked
// for, so it is not an error, and what the agent wrote before it is already in the frames
// the reader has.
function terminalEvent(status: ChatMessageStatus, error: string | null): AgUiEventBody {
  return status === 'failed'
    ? { type: 'RUN_ERROR', message: error ?? 'The agent did not finish the answer' }
    : { type: 'RUN_FINISHED' };
}
