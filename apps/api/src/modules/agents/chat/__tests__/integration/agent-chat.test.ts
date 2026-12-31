import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { app, apiKeyApi, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createAgent, teamOf } from '#tests/helpers/agents';
import { setTestJobSettings } from '#tests/helpers/jobs';
import { setRunRefusal } from '../../../core/run-refusal';
import { setWorkspaceLocks } from '#shared/workspace-locks';
import { db, agentTrace, agentTraceSpan } from '@repo/db';
import { eq } from 'drizzle-orm';

// Chatting with an external agent: a member sends a message, the agent's runner claims
// it, reports what its command produces as AG-UI events, and closes it.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Ext Bot',
    username: 'ext',
    kind: 'external',
  });
  return {
    owner,
    asOwner,
    agent: created.data!.agent,
    asRunner: apiKeyApi(created.data!.apiKey!),
  };
}

function chatOf(api: Api, agentId: number) {
  return api.projects({ projectKey: 'MKT' })['ai-agents']({ agentId });
}

function send(api: Api, agentId: number, prompt: string, threadId?: string) {
  return chatOf(api, agentId).chat.post(threadId ? { prompt, threadId } : { prompt });
}

// Claims the agent's queued answer and closes it with the given text, the way a runner
// does, so the conversation carries a reply the search can match.
async function answer(asRunner: Api, text: string) {
  const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
  await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
    events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: text }],
  });
  await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' });
}

// The stream is a raw Response rather than a JSON body, so it is driven through the
// app directly: Treaty has nothing to hand back for an event stream.
async function readStream(
  cookie: string,
  agentId: number,
  messageId: number,
): Promise<{ status: number; frames: string[] }> {
  const res = await app.handle(
    new Request(`http://localhost/projects/MKT/ai-agents/${agentId}/chat/${messageId}/stream`, {
      headers: { cookie },
    }),
  );
  if (!res.body) return { status: res.status, frames: [] };
  const text = await new Response(res.body).text();
  return { status: res.status, frames: text.split('\n\n').filter(Boolean) };
}

describe('external agent chat', () => {
  beforeEach(async () => {
    await resetDb();
    // The claim waits for work on the server, so the wait is shortened here: otherwise
    // every empty-feed assertion would sit out the full production wait.
    await setTestJobSettings({ agentChat: { claimWaitMs: 50, claimPollMs: 10 } });
  });
  afterEach(() => setRunRefusal());

  it('queues an answer the runner claims with the message framed as its task', async () => {
    const { asOwner, asRunner, agent } = await setup();

    const sent = await send(asOwner, agent.id, 'What is left for the launch?');
    expect(sent.status).toBe(200);
    expect(sent.data!.threadId).toStartWith(`chat:${agent.id}:`);

    const claimed = await asRunner['agent-chats'].claim.post();
    expect(claimed.status).toBe(200);
    expect(claimed.data!.message).toMatchObject({
      id: sent.data!.messageId,
      threadId: sent.data!.threadId,
      attempts: 1,
    });
    expect(claimed.data!.message!.prompt).toContain('What is left for the launch?');
    // A chat is the opposite of an autonomous run: someone is waiting, and the agent
    // is told so along with the project it works in.
    expect(claimed.data!.message!.systemPrompt).toContain('Run mode');
    expect(claimed.data!.message!.systemPrompt).toContain('Marketing');
  });

  it('rejects sending a message to a chat-disabled agent with 403', async () => {
    const { asOwner, agent } = await setup();
    await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .patch({ chatEnabled: false });
    const res = await send(asOwner, agent.id, 'Status?');
    expect(res.status).toBe(403);
    expect(res.error?.value).toMatchObject({ code: 'AGENT_CHAT_DISABLED' });
  });

  it("mixes the agent's own instructions into the system prompt", async () => {
    const { asOwner, asRunner, agent } = await setup();
    await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .patch({ instructions: 'Always answer in German.' });
    await send(asOwner, agent.id, 'Status?');

    const claimed = await asRunner['agent-chats'].claim.post();
    expect(claimed.data!.message!.systemPrompt).toContain('Always answer in German.');
  });

  it('carries the conversation so far into the next task', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const first = await send(asOwner, agent.id, 'Who owns the launch?');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Maria does.' }],
    });
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({ status: 'success' });

    await send(asOwner, agent.id, 'And the launch date?', first.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(second.threadId).toBe(first.data!.threadId);
    expect(second.prompt).toContain('Who owns the launch?');
    expect(second.prompt).toContain('Maria does.');
    expect(second.prompt).toContain('And the launch date?');
  });

  it('keeps an answer and an error that carry a NUL character, which text cannot hold', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const first = await send(asOwner, agent.id, 'What is in the file?');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    const events = await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Bytes \u0000 and text.' }],
    });
    expect(events.status).toBe(200);
    const result = await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'failed',
      error: 'exit\u00001',
    });
    expect(result.status).toBe(204);

    await send(asOwner, agent.id, 'Thanks.', first.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(second.prompt).toContain('Bytes \uFFFD and text.');
  });

  it('keeps the start of an answer up to the instance answer limit', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 5 });
    const first = await send(asOwner, agent.id, 'Who owns the launch?');
    await answer(asRunner, 'Maria does.');

    await send(asOwner, agent.id, 'And the launch date?', first.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(second.prompt).toContain('You: Maria\n');
    expect(second.prompt).not.toContain('Maria does.');
  });

  it('keeps an answer whole when the answer limit is 0', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 0 });
    const first = await send(asOwner, agent.id, 'Write the report');
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    // 20 deltas at the 12,000-character event cap: past the 200,000 default limit.
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      events: Array.from({ length: 20 }, () => ({
        type: 'TEXT_MESSAGE_CONTENT' as const,
        messageId: 'm1',
        delta: 'x'.repeat(12_000),
      })),
    });
    await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' });

    await send(asOwner, agent.id, 'Thanks', first.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(second.prompt).toContain(`You: ${'x'.repeat(240_000)}\n`);
  });

  it('returns nothing when the feed is empty', async () => {
    const { asRunner } = await setup();
    const res = await asRunner['agent-chats'].claim.post();
    expect(res.status).toBe(200);
    expect(res.data!.message).toBeNull();
  });

  // A thread bound to a session on the runner's machine is sent only the new message:
  // that session holds the rest, in fuller form than this transcript keeps it.
  it('sends only the new message once the thread is bound to a session', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const first = await send(asOwner, agent.id, 'Who owns the launch?');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(answer.sessionId).toBeNull();

    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Maria does.' }],
      sessionId: 'sess-abc',
    });
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({ status: 'success' });

    await send(asOwner, agent.id, 'And the launch date?', first.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(second.sessionId).toBe('sess-abc');
    expect(second.prompt).toBe('And the launch date?');
    expect(second.prompt).not.toContain('Who owns the launch?');
    // The session was started with it, so repeating it would only cost context.
    expect(second.systemPrompt).toBe('');
  });

  it('keeps the session a thread was first bound to', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Status?');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    const events = { events: [{ type: 'RUN_STARTED' as const }] };

    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      ...events,
      sessionId: 'sess-first',
    });
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      ...events,
      sessionId: 'sess-second',
    });

    const threads = await chatOf(asOwner, agent.id).threads.get();
    expect(threads.data!.items.find((t) => t.id === sent.data!.threadId)!.cliSessionId).toBe(
      'sess-first',
    );
  });

  it('shows the bound session in the thread list, and none for a fresh thread', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Status?');

    const before = await chatOf(asOwner, agent.id).threads.get();
    expect(before.data!.items.find((t) => t.id === sent.data!.threadId)!.cliSessionId).toBeNull();

    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'RUN_STARTED' }],
      sessionId: 'sess-abc',
    });

    const after = await chatOf(asOwner, agent.id).threads.get();
    expect(after.data!.items.find((t) => t.id === sent.data!.threadId)!.cliSessionId).toBe(
      'sess-abc',
    );
  });

  // The runner is what measures the context size, so the thread list is where the member
  // reads it back.
  it('keeps the context size the runner reported with the answer', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Status?');

    const fresh = await chatOf(asOwner, agent.id).threads.get();
    expect(fresh.data!.items[0].contextTokens).toBeUndefined();

    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'success',
      usage: { inputTokens: 44_945, outputTokens: 300 },
    });

    const answered = await chatOf(asOwner, agent.id).threads.get();
    expect(answered.data!.items.find((t) => t.id === sent.data!.threadId)!.contextTokens).toBe(
      45_245,
    );

    // Every answer replaces the number: only the last one says how large the context is.
    await send(asOwner, agent.id, 'And now?', sent.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: second.id }).result.post({
      status: 'success',
      usage: { inputTokens: 50_000, outputTokens: 100 },
    });

    const again = await chatOf(asOwner, agent.id).threads.get();
    expect(again.data!.items.find((t) => t.id === sent.data!.threadId)!.contextTokens).toBe(50_100);
  });

  it('tells a command that reports no counts apart from a runner that reports none', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Status?');

    // An older runner sends no field at all: the answer is stored with no number and no
    // error.
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    const closed = await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'success',
    });
    expect(closed.status).toBe(204);
    const silent = await chatOf(asOwner, agent.id).threads.get();
    expect(silent.data!.items[0].contextTokens).toBeUndefined();

    // A runner whose command has no usable counts says so with null, which the chat
    // shows as a dash.
    await send(asOwner, agent.id, 'And now?', sent.data!.threadId);
    const second = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: second.id }).result.post({
      status: 'success',
      usage: null,
    });

    const dashed = await chatOf(asOwner, agent.id).threads.get();
    expect(dashed.data!.items.find((t) => t.id === sent.data!.threadId)!.contextTokens).toBeNull();
  });

  it('keeps the counts of an answer that failed', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Status?');

    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'failed',
      error: 'Command exited with 1',
      usage: { inputTokens: 900, outputTokens: 100 },
    });

    const threads = await chatOf(asOwner, agent.id).threads.get();
    expect(threads.data!.items[0].contextTokens).toBe(1000);
  });

  it('drops the context size with the thread', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Status?');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'success',
      usage: { inputTokens: 100, outputTokens: 10 },
    });

    expect(
      (await chatOf(asOwner, agent.id).threads({ threadId: sent.data!.threadId }).delete()).status,
    ).toBe(204);

    // The next thread takes ids of its own, so nothing is left to inherit the number: it
    // is gone with the thread it belonged to.
    const after = await chatOf(asOwner, agent.id).threads.get();
    expect(after.data!.items).toHaveLength(0);
  });

  it('hands a claimed answer to no one else until its lease expires', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Hello');

    expect((await asRunner['agent-chats'].claim.post()).data!.message).not.toBeNull();
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
  });

  for (const bound of [false, true]) {
    it(`serializes concurrent claims in a ${bound ? 'bound' : 'fresh'} thread`, async () => {
      const { asOwner, asRunner, agent } = await setup();
      const first = (await send(asOwner, agent.id, 'First')).data!;
      if (bound) {
        const seed = (await asRunner['agent-chats'].claim.post()).data!.message!;
        await asRunner['agent-chats']({ messageId: seed.id }).events.post({
          sessionId: 'existing-session',
          events: [{ type: 'RUN_STARTED' }],
        });
        await asRunner['agent-chats']({ messageId: seed.id }).result.post({ status: 'success' });
      }
      const queued = await Promise.all(
        ['Second', 'Third', 'Fourth'].map((prompt) =>
          send(asOwner, agent.id, prompt, first.threadId),
        ),
      );
      const expectedIds = [
        ...(bound ? [] : [first.messageId]),
        ...queued.map((sent) => sent.data!.messageId).sort((a, b) => a - b),
      ];
      for (const id of expectedIds) {
        const runners = [asRunner, asRunner, asRunner, asRunner];
        const claims = await Promise.all(
          runners.map((runner) => runner['agent-chats'].claim.post()),
        );
        expect(claims.map((claim) => claim.status)).toEqual([200, 200, 200, 200]);
        const answers = claims.flatMap((claim) =>
          claim.data!.message ? [claim.data!.message] : [],
        );
        expect(answers).toHaveLength(1);
        expect(answers[0]).toMatchObject({
          id,
          attempts: 1,
          sessionId: bound ? 'existing-session' : null,
        });
        await asRunner['agent-chats']({ messageId: id }).result.post({ status: 'success' });
      }
    });
  }

  it('binds the initial session before issuing the next answer', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const first = (await send(asOwner, agent.id, 'First')).data!;
    const second = (await send(asOwner, agent.id, 'Second', first.threadId)).data!;
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(claimed).toMatchObject({ id: first.messageId, sessionId: null });
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      sessionId: 'new-session',
      events: [{ type: 'RUN_STARTED' }],
    });
    await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' });
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toMatchObject({
      id: second.messageId,
      sessionId: 'new-session',
      prompt: 'Second',
      systemPrompt: '',
    });
  });

  it('claims different threads concurrently while keeping each next answer queued', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const first = (await send(asOwner, agent.id, 'One')).data!;
    const other = (await send(asOwner, agent.id, 'Other')).data!;
    await send(asOwner, agent.id, 'Later', first.threadId);
    const claims = await Promise.all([
      asRunner['agent-chats'].claim.post(),
      asRunner['agent-chats'].claim.post(),
    ]);
    expect(claims.map((claim) => claim.data!.message!.id).sort((a, b) => a - b)).toEqual([
      first.messageId,
      other.messageId,
    ]);
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
  });

  for (const status of ['success', 'failed', 'canceled'] as const) {
    it(`advances past a ${status} answer and skips a canceled queued answer`, async () => {
      const { asOwner, asRunner, agent } = await setup();
      const first = (await send(asOwner, agent.id, 'First')).data!;
      const skipped = (await send(asOwner, agent.id, 'Skip', first.threadId)).data!;
      const next = (await send(asOwner, agent.id, 'Next', first.threadId)).data!;
      expect((await asRunner['agent-chats'].claim.post()).data!.message!.id).toBe(first.messageId);
      await chatOf(asOwner, agent.id).chat({ messageId: skipped.messageId }).cancel.post();
      expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
      if (status === 'canceled') {
        await chatOf(asOwner, agent.id).chat({ messageId: first.messageId }).cancel.post();
      } else {
        await asRunner['agent-chats']({ messageId: first.messageId }).result.post({ status });
      }
      expect((await asRunner['agent-chats'].claim.post()).data!.message!.id).toBe(next.messageId);
    });
  }

  it('recovers the oldest expired lease and advances after exhausted attempts', async () => {
    await setTestJobSettings({ agentChat: { leaseSeconds: 1, maxAttempts: 2 } });
    const { asOwner, asRunner, agent } = await setup();
    const first = (await send(asOwner, agent.id, 'First')).data!;
    const next = (await send(asOwner, agent.id, 'Next', first.threadId)).data!;
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toMatchObject({
      id: first.messageId,
      attempts: 1,
    });
    await asRunner['agent-chats']({ messageId: first.messageId }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'abandoned' }],
    });
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
    await Bun.sleep(1100);
    const claims = await Promise.all([
      asRunner['agent-chats'].claim.post(),
      asRunner['agent-chats'].claim.post(),
    ]);
    const answers = claims.flatMap((claim) => (claim.data!.message ? [claim.data!.message] : []));
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ id: first.messageId, attempts: 2 });
    const events = await chatOf(asOwner, agent.id)
      .chat({ messageId: first.messageId })
      .events.get();
    expect(events.data!.items).toEqual([]);
    await Bun.sleep(1100);
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toMatchObject({
      id: next.messageId,
      attempts: 1,
    });
    const failed = await chatOf(asOwner, agent.id)
      .chat({ messageId: first.messageId })
      .events.get();
    expect(failed.data!).toMatchObject({
      status: 'failed',
      error: 'Runner did not report a result',
    });
  });

  it('claims another thread when an exhausted head expires during a long poll', async () => {
    await setTestJobSettings({
      agentChat: { leaseSeconds: 1, maxAttempts: 1, claimWaitMs: 2500 },
    });
    const { asOwner, asRunner, agent } = await setup();
    const first = (await send(asOwner, agent.id, 'First')).data!;
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toMatchObject({
      id: first.messageId,
      attempts: 1,
    });
    const waiting = asRunner['agent-chats'].claim.post();
    try {
      await Bun.sleep(1100);
      const expired = await chatOf(asOwner, agent.id)
        .chat({ messageId: first.messageId })
        .events.get();
      expect(expired.data!.status).toBe('streaming');
      const other = (await send(asOwner, agent.id, 'Other')).data!;
      expect((await waiting).data!.message).toMatchObject({
        id: other.messageId,
        threadId: other.threadId,
        attempts: 1,
      });
    } finally {
      await waiting;
    }
  });

  it('fails an answer its runner abandoned once the workspace is locked', async () => {
    await setTestJobSettings({ agentChat: { leaseSeconds: 1 } });
    const { owner, asOwner, asRunner, agent } = await setup();
    const sent = (await send(asOwner, agent.id, 'Ping')).data!;
    expect((await asRunner['agent-chats'].claim.post()).data!.message!.id).toBe(sent.messageId);
    const message = 'This workspace is locked: its plan is not paid for';
    const lock = () => setWorkspaceLocks({ locked: () => new Set([owner.workspaceId!]), message });
    // The member reads the answer between claims: a locked workspace answers them 403.
    const statusAfterClaim = async () => {
      const claimed = await asRunner['agent-chats'].claim.post();
      setWorkspaceLocks();
      const page = await chatOf(asOwner, agent.id).chat({ messageId: sent.messageId }).events.get();
      lock();
      return { claimed: claimed.data!.message, page: page.data! };
    };
    lock();
    try {
      expect(await statusAfterClaim()).toMatchObject({
        claimed: null,
        page: { status: 'streaming' },
      });
      await Bun.sleep(1100);
      expect(await statusAfterClaim()).toMatchObject({
        claimed: null,
        page: { status: 'failed', error: message },
      });
    } finally {
      setWorkspaceLocks();
    }
  });

  it('reports events back with a cursor and builds the answer text from them', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Summarise the sprint');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;

    const reported = await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [
        { type: 'RUN_STARTED' },
        { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Two things ' },
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'list_issues' },
        { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"status":' },
        { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '"open"}' },
        { type: 'TOOL_CALL_END', toolCallId: 't1' },
        { type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 't1', content: '2 issues' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'are left.' },
      ],
    });
    expect(reported.status).toBe(200);
    expect(reported.data).toEqual({ canceled: false });

    const events = await chatOf(asOwner, agent.id).chat({ messageId: answer.id }).events.get();
    expect(events.status).toBe(200);
    expect(events.data!.status).toBe('streaming');
    expect(events.data!.items.map((item) => item.event.type)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_CONTENT',
    ]);

    // Reading again from the cursor returns only what arrived after it.
    const cursor = events.data!.nextCursor!;
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'RUN_FINISHED' }],
    });
    const later = await chatOf(asOwner, agent.id)
      .chat({ messageId: answer.id })
      .events.get({ query: { after: cursor } });
    expect(later.data!.items.map((item) => item.event.type)).toEqual(['RUN_FINISHED']);

    await asRunner['agent-chats']({ messageId: answer.id }).result.post({ status: 'success' });
    const transcript = await chatOf(asOwner, agent.id)
      .threads({ threadId: sent.data!.threadId })
      .messages.get();
    // The tool the runner reported stays where it was called: between the text before
    // it and the text after it, with the arguments it was given and what it answered.
    expect(transcript.data!.items).toMatchObject([
      { role: 'user', parts: [{ type: 'text', text: 'Summarise the sprint' }] },
      {
        role: 'assistant',
        parts: [
          { type: 'text', text: 'Two things ' },
          {
            type: 'tool',
            toolCallId: 't1',
            toolName: 'list_issues',
            args: '{"status":"open"}',
            result: '2 issues',
          },
          { type: 'text', text: 'are left.' },
        ],
      },
    ]);
  });

  it('streams the answer and always ends on a terminal event', async () => {
    const { owner, asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Ping');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Pong' }],
    });
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({ status: 'success' });

    const stream = await readStream(owner.cookie, agent.id, answer.id);
    expect(stream.status).toBe(200);
    // Every frame carries the event's id, which is the cursor a reconnect resumes from.
    expect(stream.frames[0]).toStartWith('id: ');
    expect(stream.frames[0]).toContain('Pong');
    // The runner reported no lifecycle events, so the end is stated for it.
    expect(stream.frames.at(-1)).toContain('RUN_FINISHED');
  });

  // Nothing is written while the answer waits for a runner, so the dropped connection is
  // the only sign that nobody reads it any more.
  it('stops reading an answer once the caller drops its stream', async () => {
    const { owner, asOwner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Ping');
    const caller = new AbortController();
    const res = await app.handle(
      new Request(
        `http://localhost/projects/MKT/ai-agents/${agent.id}/chat/${sent.data!.messageId}/stream`,
        { headers: { cookie: owner.cookie }, signal: caller.signal },
      ),
    );
    const reader = res.body!.getReader();

    caller.abort();
    expect((await reader.read()).done).toBe(true);
  });

  it('ends a failed answer with the reason it stopped', async () => {
    const { owner, asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Ping');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'failed',
      error: 'claude exited with 1',
    });

    const stream = await readStream(owner.cookie, agent.id, answer.id);
    expect(stream.frames.at(-1)).toContain('RUN_ERROR');
    expect(stream.frames.at(-1)).toContain('claude exited with 1');
  });

  it('keeps a claimed answer leased through a heartbeat', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Hello');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;

    const beat = await asRunner['agent-chats']({ messageId: answer.id }).heartbeat.post();
    expect(beat.status).toBe(200);
    expect(beat.data).toEqual({ canceled: false });
  });

  // The server has no connection to the operator's machine: the stop is returned on the
  // calls the runner already makes.
  it('tells the runner on its next report that the answer was stopped', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Summarise the sprint');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Two things ' }],
    });

    const stopped = await chatOf(asOwner, agent.id).chat({ messageId: answer.id }).cancel.post();
    expect(stopped.status).toBe(204);

    const reported = await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'are left.' }],
    });
    expect(reported.data).toEqual({ canceled: true });
    // A runner writing nothing learns of it on the heartbeat instead.
    expect((await asRunner['agent-chats']({ messageId: answer.id }).heartbeat.post()).data).toEqual(
      { canceled: true },
    );

    // What arrived before the stop stays; what was reported after it did not.
    const transcript = await chatOf(asOwner, agent.id)
      .threads({ threadId: sent.data!.threadId })
      .messages.get();
    expect(transcript.data!.items).toMatchObject([
      { role: 'user' },
      { role: 'assistant', parts: [{ type: 'text', text: 'Two things ' }], stopped: true },
    ]);
  });

  it('does not hand a stopped answer out again', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Ping');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await chatOf(asOwner, agent.id).chat({ messageId: answer.id }).cancel.post();

    expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
  });

  // The stop was asked for, so the stream ends the way a finished answer does rather
  // than reporting an error to the member who pressed it.
  it('ends a stopped answer without an error', async () => {
    const { owner, asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Ping');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: answer.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Po' }],
    });
    await chatOf(asOwner, agent.id).chat({ messageId: answer.id }).cancel.post();

    const stream = await readStream(owner.cookie, agent.id, answer.id);
    expect(stream.frames[0]).toContain('Po');
    expect(stream.frames.at(-1)).toContain('RUN_FINISHED');
  });

  it('keeps the steps of an answer as a trace only its asker reads', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Summarise the sprint');
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(claimed.usageEvents).toBe(true);
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      events: [
        {
          type: 'CUSTOM',
          name: 'usage',
          value: { model: 'gpt-5', inputTokens: 300, outputTokens: 40 },
        },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Two ' },
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'list_issues' },
        { type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 't1', content: '2 issues' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'are left.' },
      ],
    });
    await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' });

    const agents = asOwner.teams({ teamId: await teamOf(asOwner, 'MKT') })['ai-agents']({
      agentId: agent.id,
    });
    const list = (await agents.traces.get({ query: {} })).data!;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ status: 'success', runId: null, projectId: null });
    const { spans } = (await agents.traces({ traceId: list.items[0]!.traceId }).get()).data!;
    expect(spans.map(({ type, output }) => ({ type, output }))).toEqual([
      { type: 'agent_run', output: null },
      { type: 'model_inference', output: null },
      { type: 'model_chunk', output: { text: 'Two ' } },
      { type: 'tool_call', output: '2 issues' },
      { type: 'model_chunk', output: { text: 'are left.' } },
    ]);
    expect(spans[1]!.attributes).toMatchObject({ model: 'gpt-5' });

    const asMember = await addProjectMember(asOwner, 'MKT');
    const theirs = asMember.teams({ teamId: await teamOf(asOwner, 'MKT') })['ai-agents']({
      agentId: agent.id,
    });
    expect((await theirs.traces({ traceId: list.items[0]!.traceId }).get()).status).toBe(404);
  });

  it('stores a batch sent again with its offset once', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = (await send(asOwner, agent.id, 'Hello')).data!;
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    const route = asRunner['agent-chats']({ messageId: claimed.id }).events;
    const hi = { type: 'TEXT_MESSAGE_CONTENT' as const, messageId: 'm1', delta: 'Hi ' };
    const there = { type: 'TEXT_MESSAGE_CONTENT' as const, messageId: 'm1', delta: 'there' };

    expect((await route.post({ offset: 0, events: [hi] })).status).toBe(200);
    expect((await route.post({ offset: 0, events: [hi, there] })).status).toBe(200);
    expect((await route.post({ offset: 3, events: [hi] })).status).toBe(409);

    const events = await chatOf(asOwner, agent.id).chat({ messageId: claimed.id }).events.get();
    expect(events.data!.items.map((item) => item.event)).toEqual([hi, there]);
    await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' });
    const transcript = await chatOf(asOwner, agent.id)
      .threads({ threadId: sent.threadId })
      .messages.get();
    expect(transcript.data!.items[1]).toMatchObject({
      parts: [{ type: 'text', text: 'Hi there' }],
    });
  });

  it('keeps the model calls of an answer whose thread is deleted while it is written', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await asOwner.god['agent-settings'].put({ countExternalAgents: true });
    const sent = (await send(asOwner, agent.id, 'Hello')).data!;
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      events: [
        {
          type: 'CUSTOM',
          name: 'usage',
          value: { model: 'gpt-5', inputTokens: 300, outputTokens: 40 },
        },
      ],
    });

    const thread = chatOf(asOwner, agent.id).threads({ threadId: sent.threadId });
    expect((await thread.delete()).status).toBe(204);

    const traces = await db.select().from(agentTrace);
    expect(traces).toMatchObject([{ counted: true }]);
    const calls = await db
      .select()
      .from(agentTraceSpan)
      .where(eq(agentTraceSpan.type, 'model_inference'));
    expect(calls).toMatchObject([{ inputTokens: 300, outputTokens: 40 }]);
    expect(
      (await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' }))
        .status,
    ).toBe(404);
  });

  it('keeps the model calls of an answer whose agent is deleted while it is written', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await asOwner.god['agent-settings'].put({ countExternalAgents: true });
    await send(asOwner, agent.id, 'Hello');
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      events: [
        {
          type: 'CUSTOM',
          name: 'usage',
          value: { model: 'gpt-5', inputTokens: 300, outputTokens: 0 },
        },
      ],
    });

    const teamId = await teamOf(asOwner, 'MKT');
    const agents = asOwner.teams({ teamId })['ai-agents'];
    expect((await agents({ agentId: agent.id }).delete()).status).toBe(204);

    const calls = await db
      .select()
      .from(agentTraceSpan)
      .where(eq(agentTraceSpan.type, 'model_inference'));
    expect(calls).toMatchObject([{ inputTokens: 300 }]);
  });

  it('refuses the reports of an attempt claimed again', async () => {
    await setTestJobSettings({ agentChat: { leaseSeconds: 1, maxAttempts: 2 } });
    const { asOwner, asRunner, agent } = await setup();
    const sent = (await send(asOwner, agent.id, 'Hello')).data!;
    const first = (await asRunner['agent-chats'].claim.post()).data!.message!;
    expect(first.attempts).toBe(1);
    await Bun.sleep(1100);
    expect((await asRunner['agent-chats'].claim.post()).data!.message!.attempts).toBe(2);
    const answer = asRunner['agent-chats']({ messageId: first.id });
    const hi = [{ type: 'TEXT_MESSAGE_CONTENT' as const, messageId: 'm1', delta: 'Hi' }];

    expect((await answer.events.post({ attempt: 1, offset: 0, events: hi })).status).toBe(404);
    expect((await answer.heartbeat.post({ attempt: 1 })).status).toBe(404);
    expect((await answer.result.post({ attempt: 1, status: 'success' })).status).toBe(404);
    expect((await answer.events.post({ attempt: 2, offset: 0, events: hi })).status).toBe(200);
    expect((await answer.heartbeat.post({ attempt: 2 })).status).toBe(200);
    expect((await answer.result.post({ attempt: 2, status: 'success' })).status).toBe(204);
    const transcript = await chatOf(asOwner, agent.id)
      .threads({ threadId: sent.threadId })
      .messages.get();
    expect(transcript.data!.items[1]).toMatchObject({ parts: [{ type: 'text', text: 'Hi' }] });
  });

  it('keeps the steps of an abandoned attempt as a trace of their own', async () => {
    await setTestJobSettings({ agentChat: { leaseSeconds: 1, maxAttempts: 2 } });
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Hello');
    const first = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: first.id }).events.post({
      events: [
        {
          type: 'CUSTOM',
          name: 'usage',
          value: { model: 'gpt-5', inputTokens: 300, outputTokens: 40 },
        },
      ],
    });
    await Bun.sleep(1100);
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toMatchObject({
      id: first.id,
      attempts: 2,
    });
    await asRunner['agent-chats']({ messageId: first.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Hi' }],
    });
    await asRunner['agent-chats']({ messageId: first.id }).result.post({ status: 'success' });

    const agents = asOwner.teams({ teamId: await teamOf(asOwner, 'MKT') })['ai-agents']({
      agentId: agent.id,
    });
    const list = (await agents.traces.get({ query: {} })).data!;
    expect(list.items.map((item) => item.status).sort()).toEqual(['error', 'success']);
    const abandoned = list.items.find((item) => item.status === 'error')!;
    const { spans } = (await agents.traces({ traceId: abandoned.traceId }).get()).data!;
    expect(spans[0]!.error).toEqual({ message: 'Runner did not report a result' });
    expect(spans.filter((span) => span.type === 'model_inference')).toHaveLength(1);
  });

  it('ends the trace of a stopped answer without an error', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Ping');
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Po' }],
    });
    await chatOf(asOwner, agent.id).chat({ messageId: claimed.id }).cancel.post();

    const agents = asOwner.teams({ teamId: await teamOf(asOwner, 'MKT') })['ai-agents']({
      agentId: agent.id,
    });
    const [trace] = (await agents.traces.get({ query: {} })).data!.items;
    expect(trace).toMatchObject({ status: 'success' });
    const { spans } = (await agents.traces({ traceId: trace!.traceId }).get()).data!;
    expect(spans[0]!.error).toBeNull();
  });

  it('refuses an answer its budget does not cover, only while external work counts', async () => {
    const { asOwner, asRunner, agent } = await setup();
    setRunRefusal(async () => 'The agent budget is spent');
    await send(asOwner, agent.id, 'First');
    const allowed = (await asRunner['agent-chats'].claim.post()).data!.message;
    expect(allowed).not.toBeNull();
    await asRunner['agent-chats']({ messageId: allowed!.id }).result.post({ status: 'success' });

    await asOwner.god['agent-settings'].put({ countExternalAgents: true });
    const sent = await send(asOwner, agent.id, 'Second', allowed!.threadId);
    const other = await send(asOwner, agent.id, 'In another thread');
    // One claim refuses every answer the budget does not cover, not one per call.
    expect((await asRunner['agent-chats'].claim.post()).data!.message).toBeNull();
    for (const refused of [sent, other]) {
      const events = await chatOf(asOwner, agent.id)
        .chat({ messageId: refused.data!.messageId })
        .events.get();
      expect(events.data).toMatchObject({ status: 'failed', error: 'The agent budget is spent' });
    }
  });

  it("refuses to stop another member's answer", async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Private question');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    const asMember = await addProjectMember(asOwner, 'MKT');

    expect(
      (await chatOf(asMember, agent.id).chat({ messageId: answer.id }).cancel.post()).status,
    ).toBe(404);
  });

  it('records the failure the runner reports and stops taking events', async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'Hello');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;

    await asRunner['agent-chats']({ messageId: answer.id }).result.post({
      status: 'failed',
      error: 'claude exited with 1',
    });

    const events = await chatOf(asOwner, agent.id).chat({ messageId: answer.id }).events.get();
    expect(events.data!).toMatchObject({ status: 'failed', error: 'claude exited with 1' });
    expect(
      (
        await asRunner['agent-chats']({ messageId: answer.id }).events.post({
          events: [{ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'late' }],
        })
      ).status,
    ).toBe(404);
    expect(
      (await asRunner['agent-chats']({ messageId: answer.id }).result.post({ status: 'success' }))
        .status,
    ).toBe(404);
  });

  it("renames an external agent's conversation", async () => {
    const { asOwner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'First question');

    expect(
      (
        await chatOf(asOwner, agent.id)
          .threads({ threadId: sent.data!.threadId })
          .patch({ title: 'Release plan' })
      ).status,
    ).toBe(204);
    expect((await chatOf(asOwner, agent.id).threads.get()).data!.items[0].title).toBe(
      'Release plan',
    );
  });

  it('lists and deletes the conversations of an external agent', async () => {
    const { asOwner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'First question');

    const threads = await chatOf(asOwner, agent.id).threads.get();
    expect(threads.data!.items).toMatchObject([
      { id: sent.data!.threadId, title: 'First question' },
    ]);

    expect(
      (await chatOf(asOwner, agent.id).threads({ threadId: sent.data!.threadId }).delete()).status,
    ).toBe(204);
    expect((await chatOf(asOwner, agent.id).threads.get()).data!.items).toEqual([]);
  });

  it('finds a conversation by its title and by the text of both roles', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const byTitle = await send(asOwner, agent.id, 'the launch plan');
    await answer(asRunner, 'noted');
    // Asked in the second turn, so the title of that conversation does not match too.
    const byQuestion = await send(asOwner, agent.id, 'status update');
    await answer(asRunner, 'all green');
    await send(asOwner, agent.id, 'when is the launch?', byQuestion.data!.threadId);
    await answer(asRunner, 'in May');
    const byAnswer = await send(asOwner, agent.id, 'what is next?');
    await answer(asRunner, 'the launch, then the retro');
    await send(asOwner, agent.id, 'invoices');
    await answer(asRunner, 'paid');

    const res = await chatOf(asOwner, agent.id).threads.get({ query: { q: 'launch' } });
    expect(res.status).toBe(200);
    // Ranked: the title first, then the member's own message, then the agent's reply.
    expect(res.data!.items.map((t) => t.id)).toEqual([
      byTitle.data!.threadId,
      byQuestion.data!.threadId,
      byAnswer.data!.threadId,
    ]);
    expect(res.data!.items.map((t) => t.match)).toEqual(['title', 'user', 'assistant']);
    expect(res.data!.items[2].snippet).toContain('the launch, then the retro');
  });

  it("does not match a tool call's arguments or result", async () => {
    const { asOwner, asRunner, agent } = await setup();
    await send(asOwner, agent.id, 'what is left?');
    const claimed = (await asRunner['agent-chats'].claim.post()).data!.message!;
    await asRunner['agent-chats']({ messageId: claimed.id }).events.post({
      events: [
        { type: 'TOOL_CALL_START', toolCallId: 'call-1', toolCallName: 'list_issues' },
        { type: 'TOOL_CALL_ARGS', toolCallId: 'call-1', delta: '{"status":"kryptonite"}' },
        { type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 'call-1', content: 'kryptonite' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Two things.' },
      ],
    });
    await asRunner['agent-chats']({ messageId: claimed.id }).result.post({ status: 'success' });

    const res = await chatOf(asOwner, agent.id).threads.get({ query: { q: 'kryptonite' } });
    expect(res.data!.items).toEqual([]);
  });

  it('stars a conversation, lists it as its own group, and drops the star with it', async () => {
    const { asOwner, agent } = await setup();
    const kept = await send(asOwner, agent.id, 'kept');
    const plain = await send(asOwner, agent.id, 'plain');
    const thread = chatOf(asOwner, agent.id).threads({ threadId: kept.data!.threadId });

    expect((await thread.favorite.put()).status).toBe(204);

    const favorites = await chatOf(asOwner, agent.id).threads.get({ query: { favorites: true } });
    expect(favorites.data!.items.map((t) => t.id)).toEqual([kept.data!.threadId]);
    expect(favorites.data!.nextPage).toBeNull();

    // The group holds it, so the list below no longer shows it a second time.
    const rest = await chatOf(asOwner, agent.id).threads.get();
    expect(rest.data!.items.map((t) => t.id)).toEqual([plain.data!.threadId]);

    expect((await thread.favorite.delete()).status).toBe(204);
    expect(
      (await chatOf(asOwner, agent.id).threads.get({ query: { favorites: true } })).data!.items,
    ).toEqual([]);
    const back = await chatOf(asOwner, agent.id).threads.get();
    expect(back.data!.items.map((t) => t.id)).toEqual([plain.data!.threadId, kept.data!.threadId]);
  });

  it("404s starring another member's conversation", async () => {
    const { asOwner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Private question');
    const asMember = await addProjectMember(asOwner, 'MKT');

    expect(
      (await chatOf(asMember, agent.id).threads({ threadId: sent.data!.threadId }).favorite.put())
        .status,
    ).toBe(404);
  });

  it("refuses another member's thread and another agent's answer", async () => {
    const { asOwner, asRunner, agent } = await setup();
    const sent = await send(asOwner, agent.id, 'Private question');
    const answer = (await asRunner['agent-chats'].claim.post()).data!.message!;
    const asMember = await addProjectMember(asOwner, 'MKT');

    expect((await send(asMember, agent.id, 'Sneak in', sent.data!.threadId)).status).toBe(404);
    expect(
      (await chatOf(asMember, agent.id).chat({ messageId: answer.id }).events.get()).status,
    ).toBe(404);

    const other = await createAgent(asOwner, 'MKT', {
      name: 'Other Bot',
      username: 'other',
      kind: 'external',
    });
    const asOtherRunner = apiKeyApi(other.data!.apiKey!);
    expect(
      (
        await asOtherRunner['agent-chats']({ messageId: answer.id }).result.post({
          status: 'success',
        })
      ).status,
    ).toBe(404);
  });

  it('takes chat messages only for an external agent, and only from its own key', async () => {
    const { asOwner, agent } = await setup();
    const internal = await createAgent(asOwner, 'MKT', {
      name: 'In Bot',
      username: 'in',
      kind: 'internal',
    });

    // An internal agent is chatted with through /run and /run/stream instead.
    expect((await send(asOwner, internal.data!.agent.id, 'Hello')).status).toBe(400);
    // And a member's session is not a runner.
    expect((await asOwner['agent-chats'].claim.post()).status).toBe(403);
    expect((await send(asOwner, agent.id, 'Hello')).status).toBe(200);
  });

  it('lets whoever runs the team chat and keep threads without a role in the project', async () => {
    const { asOwner, agent } = await setup();
    const teamId = await teamOf(asOwner, 'MKT');
    const join = async (role: 'manager' | 'member') => {
      const user = await signUpTestUser({ team: false });
      const invite = await asOwner.teams({ teamId }).invites.post({ email: user.email, role });
      const client = authedApi(user.cookie);
      await client.invites({ token: invite.data!.token }).accept.post();
      return client;
    };
    const asManager = await join('manager');

    const sent = await send(asManager, agent.id, 'Hello');
    expect(sent.status).toBe(200);
    const { messageId, threadId } = sent.data!;
    const chat = chatOf(asManager, agent.id);
    expect((await chat.chat({ messageId }).events.get({ query: {} })).status).toBe(200);
    const threads = await chat.threads.get({ query: {} });
    expect(threads.data!.items.map((thread) => thread.id)).toEqual([threadId]);
    expect((await chat.threads({ threadId }).messages.get({ query: {} })).status).toBe(200);
    expect((await chat.threads({ threadId }).favorite.put()).status).toBe(204);
    expect((await chat.threads({ threadId }).favorite.delete()).status).toBe(204);
    expect((await chat.threads({ threadId }).patch({ title: 'Launch' })).status).toBe(204);
    expect((await chat.chat({ messageId }).cancel.post()).status).toBe(204);
    expect((await chat.threads({ threadId }).delete()).status).toBe(204);

    expect((await send(await join('member'), agent.id, 'Hello')).status).toBe(403);
  });

  it("keeps an owner-scoped agent's chat to its owner", async () => {
    const { asOwner, agent } = await setup();
    await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .patch({ runnerScope: 'owner' });
    const asMember = await addProjectMember(asOwner, 'MKT');

    expect((await send(asMember, agent.id, 'Hello')).status).toBe(403);
    expect((await send(asOwner, agent.id, 'Hello')).status).toBe(200);
  });
});
