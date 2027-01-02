import {
  db,
  agentChatEvent,
  agentChatMessage,
  agentChatThread,
  getJobSettings,
  type JobSettings,
} from '@repo/db';
import { and, asc, count, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { setTimeout as sleep } from 'node:timers/promises';
import { HttpError, iso } from '#shared/lib';
import { teamLockReason } from '#shared/workspace-locks';
import { deleteContextUsage, recordContextUsage, type ContextUsage } from '../chat-usage';
import { deleteFavorite } from '../chat-favorites';
import { appendTextPart } from '../chat-parts';
import { chatDecisions } from '../approvals/continue';
import { answerLimiter, limitError } from '../core/answer-limit';
import { runRefusal } from '../core/run-refusal';
import { countsExternalWork } from '../runner/external-trace';
import {
  LIVE_STATUSES,
  closeAbandonedAttempt,
  stopLiveAnswers,
  writeChatTraces,
} from './answer-traces';
import { attachmentPreamble, chartPreamble, projectsPreamble } from '../core/prompt/framing';
import { peoplePreamble, type Person } from '../core/prompt/run-context';
import type { ChatMessagePage, ChatPart } from '../model';
import { newChatThreadId } from '../core/runtime/thread-ids';
import { assertRunnerDrained, touchRunner, type RunnerAgent } from '../runner/service';
import type { AgUiEventBody, ChatMessageStatus } from './model';

// Chat with an external agent. The answer is produced by a runner on the operator's
// machine, so it cannot be generated in this process the way an internal agent's is:
// the member's message is stored, an empty answer is queued next to it, and the runner
// claims that answer, reports AG-UI events as its coding agent produces them, and
// closes it. The browser reads the same events back through the chat routes.
//
// The feed is deliberately separate from agent_run: a chat turn has no issue, is not
// retried after a failure the way an autonomous run is, and is claimed by a call that
// waits for work instead of polling for it.

type ChatJobs = JobSettings['agentChat'];

const PAGE_SIZE = 25;
const TITLE_LIMIT = 80;
// Events handed out per read. A stream that falls behind catches up over several reads
// instead of loading everything an agent has said in one go.
const EVENT_PAGE = 500;

// Whether the conversation is the caller's own, and with this agent where the caller
// names one. False is a 404 for everything a thread is addressed by.
export async function ownsThread(
  threadId: string,
  userId: string,
  agentId?: number,
): Promise<boolean> {
  const rows = await db
    .select({ id: agentChatThread.id })
    .from(agentChatThread)
    .where(
      and(
        eq(agentChatThread.id, threadId),
        eq(agentChatThread.userId, userId),
        ...(agentId != null ? [eq(agentChatThread.agentId, agentId)] : []),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// One page of a thread's transcript, oldest first within the page, page 0 being the
// newest — the shape the chat history loads backwards from. Null when the thread is not
// the caller's, which the route maps to a 404.
export async function getThreadMessages(
  threadId: string,
  userId: string,
  page = 0,
): Promise<ChatMessagePage | null> {
  if (!(await ownsThread(threadId, userId))) return null;
  const rows = await db
    .select()
    .from(agentChatMessage)
    .where(eq(agentChatMessage.threadId, threadId))
    .orderBy(desc(agentChatMessage.id))
    .limit(PAGE_SIZE + 1)
    .offset(page * PAGE_SIZE);
  const hasMore = rows.length > PAGE_SIZE;
  const turns = (hasMore ? rows.slice(0, PAGE_SIZE) : rows).reverse();
  const answers = await readAnswerParts(
    turns.filter((r) => r.role === 'assistant').map((r) => r.id),
  );
  const items = turns
    .map((r) => ({
      id: String(r.id),
      role: r.role as 'user' | 'assistant',
      parts:
        r.role === 'assistant'
          ? (answers.get(r.id) ?? [])
          : [{ type: 'text' as const, text: r.content }],
      createdAt: iso(r.createdAt),
      ...(r.status === 'canceled' ? { stopped: true } : {}),
    }))
    // An answer whose runner has reported nothing yet has nothing to show; the browser
    // is streaming it.
    .filter((m) => m.parts.length > 0);
  return { items, nextPage: hasMore ? page + 1 : null };
}

// The event types a transcript is made of: the answer's text, and the tool calls with
// what each was given and answered. The lifecycle events say nothing the reader sees.
const TRANSCRIPT_EVENTS = [
  'TEXT_MESSAGE_CONTENT',
  'TOOL_CALL_START',
  'TOOL_CALL_ARGS',
  'TOOL_CALL_RESULT',
];

// Rebuilds each answer's parts from the events its runner reported. A call's start is
// what puts it between the stretches of text around it; its arguments and result are
// filled in afterwards, and stay unset for a runner that reports neither.
async function readAnswerParts(messageIds: number[]): Promise<Map<number, ChatPart[]>> {
  const parts = new Map<number, ChatPart[]>();
  if (messageIds.length === 0) return parts;
  const rows = await db
    .select({
      messageId: agentChatEvent.messageId,
      type: sql<string>`${agentChatEvent.payload}->>'type'`,
      delta: sql<string | null>`${agentChatEvent.payload}->>'delta'`,
      content: sql<string | null>`${agentChatEvent.payload}->>'content'`,
      toolCallId: sql<string | null>`${agentChatEvent.payload}->>'toolCallId'`,
      toolCallName: sql<string | null>`${agentChatEvent.payload}->>'toolCallName'`,
    })
    .from(agentChatEvent)
    .where(
      and(
        inArray(agentChatEvent.messageId, messageIds),
        inArray(sql`${agentChatEvent.payload}->>'type'`, TRANSCRIPT_EVENTS),
      ),
    )
    .orderBy(asc(agentChatEvent.id));
  // The call an answer's arguments and result belong to, by the id the runner gave it.
  const calls = new Map<string, Extract<ChatPart, { type: 'tool' }>>();
  for (const row of rows) {
    const message = parts.get(row.messageId) ?? [];
    parts.set(row.messageId, message);
    const callKey = `${row.messageId}:${row.toolCallId}`;
    switch (row.type) {
      case 'TEXT_MESSAGE_CONTENT':
        appendTextPart(message, row.delta ?? '');
        break;
      case 'TOOL_CALL_START': {
        const started = {
          type: 'tool' as const,
          toolCallId: row.toolCallId ?? '',
          toolName: row.toolCallName ?? '',
        };
        message.push(started);
        calls.set(callKey, started);
        break;
      }
      case 'TOOL_CALL_ARGS': {
        const call = calls.get(callKey);
        if (call && row.delta) call.args = (call.args ?? '') + row.delta;
        break;
      }
      case 'TOOL_CALL_RESULT': {
        const call = calls.get(callKey);
        if (call && row.content) call.result = row.content;
        break;
      }
    }
  }
  return parts;
}

// Renames one of the caller's conversations. False when it is not theirs, which the
// route maps to a 404.
export async function renameThread(
  threadId: string,
  userId: string,
  title: string,
): Promise<boolean> {
  const rows = await db
    .update(agentChatThread)
    .set({ title: title.slice(0, TITLE_LIMIT), updatedAt: new Date() })
    .where(and(eq(agentChatThread.id, threadId), eq(agentChatThread.userId, userId)))
    .returning({ id: agentChatThread.id });
  return rows.length > 0;
}

export async function deleteThread(threadId: string, userId: string): Promise<boolean> {
  const own = and(eq(agentChatThread.id, threadId), eq(agentChatThread.userId, userId));
  const [thread] = await db.select({ id: agentChatThread.id }).from(agentChatThread).where(own);
  if (!thread) return false;
  await stopLiveAnswers(eq(agentChatMessage.threadId, threadId));
  const rows = await db.delete(agentChatThread).where(own).returning({ id: agentChatThread.id });
  if (rows.length === 0) return false;
  await deleteContextUsage(threadId);
  await deleteFavorite(threadId);
  return true;
}

// Stores the member's message and queues the answer next to it. A thread id continues
// that conversation; without one a thread is created, titled after the message. Null
// when the thread named is not the caller's.
export async function sendMessage(input: {
  agentId: number;
  userId: string;
  prompt: string;
  threadId?: string;
}): Promise<{ threadId: string; messageId: number } | null> {
  const { agentId, userId, prompt } = input;
  return db.transaction(async (tx) => {
    let threadId = input.threadId;
    if (threadId) {
      const rows = await tx
        .select({ id: agentChatThread.id })
        .from(agentChatThread)
        .where(
          and(
            eq(agentChatThread.id, threadId),
            eq(agentChatThread.agentId, agentId),
            eq(agentChatThread.userId, userId),
          ),
        )
        .limit(1);
      if (!rows[0]) return null;
      await tx
        .update(agentChatThread)
        .set({ updatedAt: new Date() })
        .where(eq(agentChatThread.id, threadId));
    } else {
      threadId = newChatThreadId(agentId, userId);
      await tx
        .insert(agentChatThread)
        .values({ id: threadId, agentId, userId, title: prompt.slice(0, TITLE_LIMIT) });
    }
    await tx
      .insert(agentChatMessage)
      .values({ threadId, agentId, role: 'user', content: prompt, status: 'success' });
    const answer = await tx
      .insert(agentChatMessage)
      .values({ threadId, agentId, role: 'assistant' })
      .returning({ id: agentChatMessage.id });
    return { threadId, messageId: answer[0].id };
  });
}

export interface ClaimedChat {
  usageEvents: boolean;
  id: number;
  threadId: string;
  prompt: string;
  systemPrompt: string;
  attempts: number;
  sessionId: string | null;
}

// The claim's raw row: the answer plus what the prompts are built from.
interface ClaimedRow {
  id: number;
  threadId: string;
  attempts: number;
  userId: string;
  requesterName: string | null;
  requesterUsername: string | null;
  sessionId: string | null;
}

// Fails answers handed out too many times without a result, so a chat whose runner
// keeps dying ends visibly instead of being served forever. Called once per claim, not
// once per look at the feed: a claim waits for work and looks many times.
async function expireExhausted(agentId: number, chat: ChatJobs): Promise<void> {
  const rows = await db
    .update(agentChatMessage)
    .set({
      status: 'failed',
      lastError: 'Runner did not report a result',
      finishedAt: new Date(),
    })
    .where(
      and(
        eq(agentChatMessage.agentId, agentId),
        inArray(agentChatMessage.status, LIVE_STATUSES),
        sql`${agentChatMessage.attempts} >= ${chat.maxAttempts}`,
        sql`${agentChatMessage.nextAttemptAt} <= now()`,
      ),
    )
    .returning({ id: agentChatMessage.id });
  await writeChatTraces(rows.map((row) => row.id));
}

// Waits for the agent's next answer to produce and hands it over under a lease, or null
// when none turns up in time. Waiting instead of polling is what makes an answer start
// the moment it is sent.
export async function claimNextMessage(agent: RunnerAgent): Promise<ClaimedChat | null> {
  assertRunnerDrained(agent);
  await touchRunner(agent.id);
  const { agentChat: chat } = await getJobSettings();
  await expireExhausted(agent.id, chat);
  const locked = await failLockedMessages(agent);
  const deadline = Date.now() + chat.claimWaitMs;
  for (;;) {
    const message = locked ? null : await claimMessage(agent, chat);
    if (message) return message;
    if (Date.now() >= deadline) return null;
    await sleep(Math.min(chat.claimPollMs, Math.max(0, deadline - Date.now())));
  }
}

// The agent's next due answer without waiting for one, for an agent whose answers are
// sent to its invocation URL rather than claimed.
export async function takeNextMessage(agent: RunnerAgent): Promise<ClaimedChat | null> {
  const { agentChat: chat } = await getJobSettings();
  await expireExhausted(agent.id, chat);
  if (await failLockedMessages(agent)) return null;
  return claimMessage(agent, chat);
}

// Fails the answers an agent whose team is in a locked workspace has not started instead of
// handing them out, as its runs are (takeNextRun), and says whether it did. One it is writing
// goes on, as a run under way does. One whose lease ran out has no runner left on it, and
// no claim takes it again while the workspace is locked.
async function failLockedMessages(agent: RunnerAgent): Promise<boolean> {
  const lockReason = await teamLockReason(agent.teamId);
  if (lockReason === null) return false;
  const failed = { status: 'failed' as const, lastError: lockReason, finishedAt: new Date() };
  await db
    .update(agentChatMessage)
    .set(failed)
    .where(and(eq(agentChatMessage.agentId, agent.id), eq(agentChatMessage.status, 'pending')));
  const abandoned = await db
    .update(agentChatMessage)
    .set(failed)
    .where(
      and(
        eq(agentChatMessage.agentId, agent.id),
        eq(agentChatMessage.status, 'streaming'),
        sql`${agentChatMessage.nextAttemptAt} <= now()`,
      ),
    )
    .returning({ id: agentChatMessage.id });
  await writeChatTraces(abandoned.map((row) => row.id));
  return true;
}

// Takes the agent's next due answer, or null when it has none. Claiming clears whatever
// a previous attempt produced: the answer is generated again from the start, and the
// browser would otherwise read the abandoned half twice.
async function claimMessage(agent: RunnerAgent, chat: ChatJobs): Promise<ClaimedChat | null> {
  const claimed = await db.transaction(async (tx) => {
    const threads = await tx.execute(sql`
      WITH live_heads AS MATERIALIZED (
        SELECT q.thread_id, min(q.id) AS id FROM agent_chat_message q
        WHERE q.agent_id = ${agent.id}
          AND q.role = 'assistant'
          AND q.status IN ('pending', 'streaming')
        GROUP BY q.thread_id
      ), ready_heads AS MATERIALIZED (
        SELECT h.thread_id FROM live_heads h
        JOIN agent_chat_message head ON head.id = h.id
        WHERE head.next_attempt_at <= now()
          AND head.attempts < ${chat.maxAttempts}
        ORDER BY head.next_attempt_at, head.id
      )
      SELECT t.id FROM ready_heads h
      CROSS JOIN LATERAL (
        SELECT t.id FROM agent_chat_thread t
        WHERE t.id = h.thread_id AND t.agent_id = ${agent.id}
        FOR UPDATE SKIP LOCKED
      ) t
      LIMIT 1
    `);
    const thread = (threads as unknown as { id: string }[])[0];
    if (!thread) return null;
    // Re-read the first unfinished answer after taking the thread lock: a concurrent
    // claim may have committed while the thread selection used an earlier snapshot.
    const updated = await tx.execute(sql`
      UPDATE agent_chat_message m
      SET attempts = m.attempts + 1,
          status = 'streaming',
          content = '',
          started_at = coalesce(m.started_at, now()),
          next_attempt_at = now() + make_interval(secs => ${chat.leaseSeconds})
      WHERE m.id = (
        SELECT q.id FROM agent_chat_message q
        WHERE q.thread_id = ${thread.id}
          AND q.role = 'assistant'
          AND q.status IN ('pending', 'streaming')
        ORDER BY q.id
        LIMIT 1
      )
        AND m.status IN ('pending', 'streaming')
        AND m.next_attempt_at <= now()
        AND m.attempts < ${chat.maxAttempts}
      RETURNING
        m.id,
        m.thread_id AS "threadId",
        m.attempts,
        (SELECT t.user_id FROM agent_chat_thread t WHERE t.id = m.thread_id) AS "userId",
        (SELECT u.name FROM agent_chat_thread t JOIN "user" u ON u.id = t.user_id
           WHERE t.id = m.thread_id) AS "requesterName",
        (SELECT u.username FROM agent_chat_thread t JOIN "user" u ON u.id = t.user_id
           WHERE t.id = m.thread_id) AS "requesterUsername",
        (SELECT cli_session_id FROM agent_chat_thread t WHERE t.id = m.thread_id) AS "sessionId"
    `);
    const row = (updated as unknown as ClaimedRow[])[0];
    if (!row) return null;
    // The earlier attempt's events leave with the claim, so an answer stopped right after it
    // has none to write as this attempt's.
    const events = await tx
      .delete(agentChatEvent)
      .where(eq(agentChatEvent.messageId, row.id))
      .returning({
        id: agentChatEvent.id,
        payload: agentChatEvent.payload,
        createdAt: agentChatEvent.createdAt,
      });
    return { row, events };
  });
  if (!claimed) return null;
  const { row } = claimed;
  await closeAbandonedAttempt(row.id, row.attempts - 1, claimed.events);
  // While external work is counted, a spent budget refuses the answer as it refuses an
  // internal agent's. A chat names no project, so only the team's, the workspace's and the
  // member's own budgets apply. The next answer is handed out in its place.
  if (await countsExternalWork()) {
    const refused = await runRefusal({
      agentId: agent.id,
      teamId: agent.teamId,
      projectId: null,
      userId: row.userId,
    });
    if (refused) {
      await db
        .update(agentChatMessage)
        .set({ status: 'failed', lastError: limitError(refused), finishedAt: new Date() })
        .where(eq(agentChatMessage.id, row.id));
      return claimMessage(agent, chat);
    }
  }
  // A thread bound to a live session on the runner's machine needs neither the earlier
  // turns nor the system prompt again: that session already holds both, in fuller form
  // than the transcript here keeps them.
  const resumed = row.sessionId !== null;
  const history = await readHistory(row.threadId, row.id, resumed ? 1 : chat.historyMessages);
  const asked = history.pop()?.content ?? '';
  const decisions = await chatDecisions(row.threadId);
  const question = decisions ? `${decisions}\n\n${asked}` : asked;
  return {
    usageEvents: true,
    id: row.id,
    threadId: row.threadId,
    prompt: resumed ? question : frameChatPrompt(history, question),
    systemPrompt: resumed
      ? ''
      : buildSystemPrompt(agent, {
          name: row.requesterName ?? 'the member',
          username: row.requesterUsername,
        }),
    attempts: row.attempts,
    sessionId: row.sessionId,
  };
}

// Binds a thread to the session its runner started, addressed through the answer being
// produced so the runner needs no separate lookup. The first report wins: a retry of the
// same answer starts a new session, and rebinding would strand the one already recorded.
export async function setThreadSession(
  agentId: number,
  messageId: number,
  sessionId: string,
): Promise<void> {
  await db
    .update(agentChatThread)
    .set({ cliSessionId: sessionId })
    .where(
      and(
        sql`${agentChatThread.cliSessionId} IS NULL`,
        inArray(
          agentChatThread.id,
          db
            .select({ id: agentChatMessage.threadId })
            .from(agentChatMessage)
            .where(and(eq(agentChatMessage.id, messageId), eq(agentChatMessage.agentId, agentId))),
        ),
      ),
    );
}

// The last `limit` turns before the claimed answer, oldest first. The last of them is the
// message being answered; a thread whose session already remembers everything before it
// takes just that one.
async function readHistory(
  threadId: string,
  beforeMessageId: number,
  limit: number,
): Promise<{ role: string; content: string }[]> {
  const rows = await db
    .select({ role: agentChatMessage.role, content: agentChatMessage.content })
    .from(agentChatMessage)
    .where(
      and(
        eq(agentChatMessage.threadId, threadId),
        sql`${agentChatMessage.id} < ${beforeMessageId}`,
        sql`length(${agentChatMessage.content}) > 0`,
      ),
    )
    .orderBy(desc(agentChatMessage.id))
    .limit(limit);
  return rows.reverse();
}

// What the agent is told before the task: the projects it works in, that a person is
// waiting in a chat, who that person is, and last the operator's own instructions,
// which therefore win over the generic parts. A chat is held with the agent rather
// than inside a project, so every project it reaches is named.
function buildSystemPrompt(agent: RunnerAgent, requester: Person): string {
  const instructions = agent.instructions?.trim();
  return (
    projectsPreamble(agent.projects) +
    chatModePreamble() +
    peoplePreamble({ requester }) +
    chartPreamble() +
    attachmentPreamble() +
    (instructions ? `## Instructions\n${instructions}\n` : '')
  );
}

// The counterpart of runModePreamble for a chat: here a human is present, so the
// autonomous-run rule about never asking questions does not apply.
function chatModePreamble(): string {
  return [
    '## Run mode',
    'You are in a chat with a person who is waiting for your reply in the app. What you',
    'print is what they read, so answer them directly and keep it short. Ask a clarifying',
    'question when you genuinely need one — unlike an autonomous run, someone is there to',
    'answer it.',
    '',
    '',
  ].join('\n');
}

function frameChatPrompt(history: { role: string; content: string }[], prompt: string): string {
  const lines: string[] = [];
  if (history.length > 0) {
    lines.push('Earlier in this conversation:', '');
    for (const m of history) {
      lines.push(`${m.role === 'user' ? 'Person' : 'You'}: ${m.content}`, '');
    }
  }
  lines.push('The person writes:', '', prompt);
  return lines.join('\n');
}

// When a claimed answer falls back to the feed unless the runner reports again.
async function leaseUntil() {
  const { leaseSeconds } = (await getJobSettings()).agentChat;
  return sql`now() + make_interval(secs => ${leaseSeconds})`;
}

// The answer a runner call addresses: this agent's, and not finished yet.
// With `attempt`, only the attempt the runner claimed: a runner whose lease ran out may still
// report after the answer was claimed again.
function liveAnswer(agentId: number, messageId: number, attempt?: number) {
  return and(
    eq(agentChatMessage.id, messageId),
    eq(agentChatMessage.agentId, agentId),
    inArray(agentChatMessage.status, LIVE_STATUSES),
    attempt === undefined ? undefined : eq(agentChatMessage.attempts, attempt),
  );
}

// Whether the answer a runner call addressed was stopped from the chat, as opposed to
// not being this agent's or having ended some other way.
async function wasCanceled(agentId: number, messageId: number): Promise<boolean> {
  const rows = await db
    .select({ status: agentChatMessage.status })
    .from(agentChatMessage)
    .where(and(eq(agentChatMessage.id, messageId), eq(agentChatMessage.agentId, agentId)))
    .limit(1);
  return rows[0]?.status === 'canceled';
}

// Records what the runner reported. Text deltas also grow the answer's own text, so the
// transcript reads correctly even if the browser never watched the stream. A batch with an
// offset stores only the events after those already stored; one from an older runner has
// none and is stored whole.
export async function appendEvents(
  agentId: number,
  messageId: number,
  { events, offset, attempt }: { events: AgUiEventBody[]; offset?: number; attempt?: number },
): Promise<ChatAck | null> {
  // Read before the transaction: see answerLimiter.
  const [limit, lease] = await Promise.all([answerLimiter(), leaseUntil()]);
  const live = await db.transaction(async (tx) => {
    const [answer] = await tx
      .select({ id: agentChatMessage.id })
      .from(agentChatMessage)
      .where(liveAnswer(agentId, messageId, attempt))
      .for('update');
    if (!answer) return false;
    let unseen = events;
    if (offset !== undefined) {
      const [{ total }] = await tx
        .select({ total: count() })
        .from(agentChatEvent)
        .where(eq(agentChatEvent.messageId, messageId));
      if (offset > total) throw new HttpError(409, 'Unexpected event offset');
      unseen = events.slice(total - offset);
    }
    await tx
      .update(agentChatMessage)
      .set({
        content: limit(sql`${agentChatMessage.content} || ${textOf(unseen)}`),
        nextAttemptAt: lease,
      })
      .where(eq(agentChatMessage.id, messageId));
    if (unseen.length > 0) {
      await tx
        .insert(agentChatEvent)
        .values(unseen.map((event) => ({ messageId, payload: event })));
    }
    return true;
  });
  if (!live) return (await wasCanceled(agentId, messageId)) ? { canceled: true } : null;
  return { canceled: false };
}

function textOf(events: AgUiEventBody[]): string {
  return events.map((e) => (e.type === 'TEXT_MESSAGE_CONTENT' ? e.delta : '')).join('');
}

export async function heartbeatMessage(
  agentId: number,
  messageId: number,
  attempt?: number,
): Promise<ChatAck | null> {
  await touchRunner(agentId);
  const rows = await db
    .update(agentChatMessage)
    .set({ nextAttemptAt: await leaseUntil() })
    .where(liveAnswer(agentId, messageId, attempt))
    .returning({ id: agentChatMessage.id });
  if (rows.length > 0) return { canceled: false };
  return (await wasCanceled(agentId, messageId)) ? { canceled: true } : null;
}

// Stops the answer on the member's word. Terminal, like a failure: no claim, retry or
// lease extension looks at a canceled row again, so the runner learns of the stop on
// its next report and nothing hands the answer out afterwards. True once the answer is
// the caller's, whether or not it was still running — pressing stop as it ends is not
// an error.
export async function cancelMessage(
  messageId: number,
  agentId: number,
  userId: string,
): Promise<boolean> {
  const owned = await db
    .select({ id: agentChatMessage.id })
    .from(agentChatMessage)
    .innerJoin(agentChatThread, eq(agentChatThread.id, agentChatMessage.threadId))
    .where(
      and(
        eq(agentChatMessage.id, messageId),
        eq(agentChatMessage.agentId, agentId),
        eq(agentChatThread.userId, userId),
      ),
    )
    .limit(1);
  if (!owned[0]) return false;
  const stopped = await db
    .update(agentChatMessage)
    .set({ status: 'canceled', finishedAt: new Date() })
    .where(liveAnswer(agentId, messageId))
    .returning({ id: agentChatMessage.id });
  await writeChatTraces(stopped.map((row) => row.id));
  return true;
}

// Closes the answer. A failure is terminal: the runner ran the command and it failed,
// so serving the same answer again would only repeat it.
export async function finishMessage(
  agentId: number,
  messageId: number,
  result: {
    attempt?: number;
    status: 'success' | 'failed';
    error?: string | null;
    usage?: ContextUsage | null;
  },
): Promise<boolean> {
  await touchRunner(agentId);
  const rows = await db
    .update(agentChatMessage)
    .set({
      status: result.status,
      lastError: result.status === 'failed' ? limitError(result.error ?? 'Answer failed') : null,
      finishedAt: new Date(),
    })
    .where(liveAnswer(agentId, messageId, result.attempt))
    .returning({ id: agentChatMessage.id, threadId: agentChatMessage.threadId });
  if (rows.length > 0) {
    await writeChatTraces([rows[0].id]);
    // Undefined is a runner that said nothing about the context — an older one, or a
    // command that reports no counts at all — and the thread keeps the number it has.
    if (result.usage !== undefined) {
      await recordContextUsage(rows[0].threadId, agentId, result.usage);
    }
    return true;
  }
  // Stopped from the chat while the command was ending: the answer is already closed,
  // so there is nothing to record and nothing wrong.
  return wasCanceled(agentId, messageId);
}

// What a runner is told on every report: whether the answer it is producing was stopped.
export interface ChatAck {
  canceled: boolean;
}

export interface ChatEventPage {
  items: { id: number; event: AgUiEventBody }[];
  status: ChatMessageStatus;
  error: string | null;
  nextCursor: number | null;
  // Whether reading again from nextCursor returns more of what is already stored, as
  // opposed to waiting for the agent to say something new.
  hasMore: boolean;
}

// The answer's events after the given cursor, with the answer's own state so a reader
// knows whether more are coming. Null when the answer is not the caller's.
export async function readEvents(
  messageId: number,
  agentId: number,
  userId: string,
  after = 0,
): Promise<ChatEventPage | null> {
  const rows = await db
    .select({
      status: agentChatMessage.status,
      lastError: agentChatMessage.lastError,
    })
    .from(agentChatMessage)
    .innerJoin(agentChatThread, eq(agentChatThread.id, agentChatMessage.threadId))
    .where(
      and(
        eq(agentChatMessage.id, messageId),
        eq(agentChatMessage.agentId, agentId),
        eq(agentChatThread.userId, userId),
      ),
    )
    .limit(1);
  const message = rows[0];
  if (!message) return null;
  const eventRows = await db
    .select({ id: agentChatEvent.id, payload: agentChatEvent.payload })
    .from(agentChatEvent)
    .where(and(eq(agentChatEvent.messageId, messageId), gt(agentChatEvent.id, after)))
    .orderBy(asc(agentChatEvent.id))
    .limit(EVENT_PAGE + 1);
  const hasMore = eventRows.length > EVENT_PAGE;
  const events = hasMore ? eventRows.slice(0, EVENT_PAGE) : eventRows;
  return {
    items: events.map((e) => ({ id: e.id, event: e.payload as AgUiEventBody })),
    status: message.status as ChatMessageStatus,
    error: message.lastError,
    nextCursor: events.at(-1)?.id ?? null,
    hasMore,
  };
}
