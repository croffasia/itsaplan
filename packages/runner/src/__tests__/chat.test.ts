import { expect, it } from 'bun:test';
import type { AgUiEvent } from '../agui';
import { answer } from '../chat';
import { Client, type ChatMessage } from '../client';
import type { RunnerConfig } from '../config';

const message: ChatMessage = {
  id: 7,
  attempts: 2,
  threadId: 't',
  prompt: '',
  systemPrompt: '',
  sessionId: null,
};

// One line of output per tool call, all printed at once, so a single flush holds more
// events than the server takes in one request.
function toolCallsConfig(count: number): RunnerConfig {
  const lines = Array.from({ length: count }, (_, id) =>
    JSON.stringify({
      type: 'item.completed',
      item: { id: String(id), type: 'command_execution', command: 'ls', aggregated_output: 'ok' },
    }),
  );
  lines.push(
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Done' } }),
  );
  return {
    name: '',
    url: 'http://plan.test',
    apiKey: 'test',
    command: `printf '%s\\n' '${lines.join('\n')}'; sleep 1`,
    args: [],
    env: {},
    concurrency: 1,
    pollIntervalMs: 1000,
    timeoutMs: 5000,
    outputFormat: 'codex-jsonl',
  };
}

it('sends an answer of more than 200 events in requests the server accepts', async () => {
  const original = globalThis.fetch;
  const sizes: number[] = [];
  const stored: AgUiEvent[] = [];
  const results: Record<string, unknown>[] = [];
  // The limit of chatEventsBody: more than 200 events is refused with 422.
  globalThis.fetch = (async (input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(input).endsWith('/result')) results.push(body);
    if (!String(input).endsWith('/events')) return Response.json({});
    sizes.push(body.events.length);
    if (body.events.length > 200) return new Response('Too many events', { status: 422 });
    expect(body).toMatchObject({ attempt: 2, offset: stored.length });
    stored.push(...body.events);
    return Response.json({ canceled: false });
  }) as typeof fetch;
  const config = toolCallsConfig(100);
  try {
    await answer(config, new Client(config), message, new AbortController());
    expect(Math.max(...sizes)).toBeLessThanOrEqual(200);
    expect(stored.filter((e) => e.type === 'TOOL_CALL_START')).toHaveLength(100);
    expect(stored[0].type).toBe('RUN_STARTED');
    expect(stored[stored.length - 1].type).toBe('RUN_FINISHED');
    expect(results).toEqual([expect.objectContaining({ attempt: 2, status: 'success' })]);
  } finally {
    globalThis.fetch = original;
  }
}, 15_000);

it('sends the last events of an answer again when a replica could not read them', async () => {
  const original = globalThis.fetch;
  const stored: AgUiEvent[] = [];
  const results: Record<string, unknown>[] = [];
  let refused = false;
  // An older replica refuses a batch it cannot read, such as one with a model call.
  globalThis.fetch = (async (input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(input).endsWith('/result')) results.push(body);
    if (!String(input).endsWith('/events')) return Response.json({});
    const last = body.events.some((event: AgUiEvent) => event.type === 'RUN_FINISHED');
    if (last && !refused) {
      refused = true;
      return new Response('Unknown event', { status: 400 });
    }
    stored.push(...body.events);
    return Response.json({ canceled: false });
  }) as typeof fetch;
  const config = toolCallsConfig(1);
  try {
    await answer(config, new Client(config), message, new AbortController());
    expect(refused).toBe(true);
    expect(stored[stored.length - 1].type).toBe('RUN_FINISHED');
    expect(results).toEqual([expect.objectContaining({ status: 'success' })]);
  } finally {
    globalThis.fetch = original;
  }
}, 15_000);

it('sends nothing more of an answer once the server says it was stopped', async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = (async (input) => {
    requests.push(new URL(String(input)).pathname);
    return Response.json({ canceled: true });
  }) as typeof fetch;
  const config = toolCallsConfig(100);
  try {
    await answer(config, new Client(config), message, new AbortController());
    expect(requests).toEqual(['/agent-chats/7/events']);
  } finally {
    globalThis.fetch = original;
  }
}, 15_000);

it('retries the session binding with the first failed batch', async () => {
  const config = {
    ...toolCallsConfig(0),
    command: `echo '{"type":"thread.started","thread_id":"session-1"}'`,
  };
  const client = new Client(config);
  const batches: { offset: number; sessionId?: string }[] = [];
  client.chatEvents = async (_message, offset, _events, sessionId) => {
    batches.push({ offset, sessionId });
    if (batches.length === 1) throw new TypeError('Network error');
    return false;
  };
  client.chatResult = async () => {};

  await answer(config, client, message, new AbortController());

  expect(batches.slice(0, 2)).toEqual([
    { offset: 0, sessionId: 'session-1' },
    { offset: 0, sessionId: 'session-1' },
  ]);
});

it('skips the result if the server cancels the answer on its final flush', async () => {
  const config = { ...toolCallsConfig(0), command: 'echo done' };
  const client = new Client(config);
  let reported = false;
  client.chatEvents = async (_message, _offset, events) =>
    events.some((event) => event.type === 'RUN_FINISHED');
  client.chatResult = async () => {
    reported = true;
  };
  const stop = new AbortController();

  await answer(config, client, message, stop);

  expect(stop.signal.aborted).toBe(true);
  expect(reported).toBe(false);
});
