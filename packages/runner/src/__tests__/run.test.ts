import { expect, it, spyOn } from 'bun:test';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnswerStream, type AgUiEvent } from '../agui';
import { Client, type Run } from '../client';
import type { RunnerConfig } from '../config';
import { PRESETS } from '../presets';
import { runTask } from '../run';
import { handleChat, handleRun } from '../tasks';

const sessionId = '0199a213-81c0-7800-8aa1-bbab2a035a53';

it('captures Codex command starts, MCP calls and file changes without duplicate tool calls', async () => {
  const events: AgUiEvent[] = [];
  const stream = new AnswerStream('codex-jsonl', 'thread', '1', async (batch) => {
    events.push(...batch);
  });
  const command = {
    id: 'cmd',
    type: 'command_execution',
    command: 'ls',
    aggregated_output: 'README.md',
  };
  for (const event of [
    { type: 'thread.started', thread_id: sessionId },
    { type: 'item.started', item: command },
    { type: 'item.completed', item: command },
    {
      type: 'item.completed',
      item: {
        id: 'mcp',
        type: 'mcp_tool_call',
        tool: 'get_issue',
        arguments: { id: 1 },
        result: { title: 'Task' },
      },
    },
    {
      type: 'item.completed',
      item: {
        id: 'file',
        type: 'file_change',
        status: 'completed',
        changes: [{ path: 'README.md', kind: 'update' }],
      },
    },
  ])
    stream.write(JSON.stringify(event) + '\n');
  await stream.finish();
  expect(stream.startedSession()).toBe(sessionId);
  expect(events.filter((e) => e.type === 'TOOL_CALL_START')).toHaveLength(3);
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'TOOL_CALL_RESULT', toolCallId: 'cmd', content: 'README.md' }),
  );
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'TOOL_CALL_START', toolCallName: 'get_issue' }),
  );
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'TOOL_CALL_START', toolCallName: 'file_change' }),
  );
});

it('executes a queued task and reports its session and tool events before the final result', async () => {
  const original = globalThis.fetch;
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (input, init) => {
    posts.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
    return Response.json({ nextOffset: 100, truncated: false });
  }) as typeof fetch;
  const output = [
    { type: 'thread.started', thread_id: sessionId },
    {
      type: 'item.completed',
      item: {
        id: 'tool',
        type: 'command_execution',
        command: 'ls',
        aggregated_output: 'README.md',
      },
    },
    { type: 'item.completed', item: { id: 'msg', type: 'agent_message', text: 'Done' } },
  ]
    .map((event) => JSON.stringify(event))
    .join('\n');
  const config: RunnerConfig = {
    name: '',
    url: 'http://plan.test',
    apiKey: 'test',
    command: `printf '%s' '${output}'`,
    args: [],
    env: {},
    concurrency: 1,
    pollIntervalMs: 1000,
    timeoutMs: 5000,
    outputFormat: 'codex-jsonl',
  };
  const run: Run = {
    id: 1,
    attempts: 2,
    traceEvents: true,
    trigger: 'manual',
    prompt: 'Task',
    systemPrompt: '',
    issueId: null,
    issueIdentifier: null,
  };
  try {
    await handleRun(config, new Client(config), () => {}, run);
    expect(posts[0].path).toBe('/agent-runs/1/events');
    expect(posts[0].body).toMatchObject({ attempt: 2, offset: 0, sessionId });
    expect(posts[0].body.events).toContainEqual(
      expect.objectContaining({ type: 'TOOL_CALL_RESULT', content: 'README.md' }),
    );
    expect(posts[posts.length - 1].path).toBe('/agent-runs/1/result');
    expect(posts[posts.length - 1].body).toMatchObject({
      status: 'success',
      attempt: 2,
      output: 'Done',
      sessionId,
    });
  } finally {
    globalThis.fetch = original;
  }
});

it('reports the session it was given to resume with the result', async () => {
  const original = globalThis.fetch;
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (input, init) => {
    posts.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
    return Response.json({ nextOffset: 100, truncated: false });
  }) as typeof fetch;
  const output = JSON.stringify({
    type: 'item.completed',
    item: { id: 'msg', type: 'agent_message', text: 'Done' },
  });
  const config: RunnerConfig = {
    name: '',
    url: 'http://plan.test',
    apiKey: 'test',
    command: `printf '%s' '${output}'`,
    args: [],
    env: {},
    concurrency: 1,
    pollIntervalMs: 1000,
    timeoutMs: 5000,
    outputFormat: 'codex-jsonl',
  };
  const run: Run = {
    id: 1,
    attempts: 1,
    trigger: 'manual',
    prompt: 'Next step',
    systemPrompt: '',
    issueId: null,
    issueIdentifier: null,
    sessionId,
  };
  try {
    await handleRun(config, new Client(config), () => {}, run);
    expect(posts[posts.length - 1]).toMatchObject({
      path: '/agent-runs/1/result',
      body: { status: 'success', output: 'Done', sessionId },
    });
  } finally {
    globalThis.fetch = original;
  }
});

it('retries a partially accepted stream batch with its original offsets', async () => {
  const original = globalThis.fetch;
  const offsets: number[] = [];
  let failed = false;
  globalThis.fetch = (async (input, init) => {
    if (String(input).endsWith('/events')) {
      const body = JSON.parse(String(init?.body));
      offsets.push(body.offset);
      if (body.offset === 200 && !failed) {
        failed = true;
        throw new Error('Lost response');
      }
    }
    return Response.json({ nextOffset: 0, truncated: false });
  }) as typeof fetch;
  const lines = Array.from({ length: 60 }, (_, id) =>
    JSON.stringify({
      type: 'item.completed',
      item: { id: String(id), type: 'command_execution', command: 'ls', aggregated_output: 'ok' },
    }),
  );
  lines.push(
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Done' } }),
  );
  const config: RunnerConfig = {
    name: '',
    url: 'http://plan.test',
    apiKey: 'test',
    command: `printf '%s\\n' '${lines.join('\n')}'; sleep 2`,
    args: [],
    env: {},
    concurrency: 1,
    pollIntervalMs: 1000,
    timeoutMs: 5000,
    outputFormat: 'codex-jsonl',
  };
  try {
    await runTask(
      config,
      new Client(config),
      {
        id: 1,
        attempts: 1,
        traceEvents: true,
        trigger: 'manual',
        prompt: '',
        systemPrompt: '',
        issueId: null,
        issueIdentifier: null,
      },
      new AbortController(),
    );
    expect(offsets.slice(0, 3)).toEqual([0, 200, 200]);
  } finally {
    globalThis.fetch = original;
  }
}, 15_000);

const shortTaskConfig: RunnerConfig = {
  name: '',
  url: 'http://plan.test',
  apiKey: 'test',
  command: "printf 'Done'",
  args: [],
  env: {},
  concurrency: 1,
  pollIntervalMs: 1000,
  timeoutMs: 5000,
  outputFormat: 'text',
};
const shortRun: Run = {
  id: 1,
  attempts: 2,
  traceEvents: true,
  trigger: 'manual',
  prompt: '',
  systemPrompt: '',
  issueId: null,
  issueIdentifier: null,
};

function isFinalBatch(body: Record<string, unknown>): boolean {
  const events = body.events as AgUiEvent[];
  return events.some((event) => event.type === 'RUN_FINISHED' || event.type === 'RUN_ERROR');
}

for (const feed of ['run', 'chat']) {
  it(`splits an oversized ${feed} event batch and retries only the unacknowledged part`, async () => {
    const original = globalThis.fetch;
    const stored: AgUiEvent[] = [];
    const reports: Record<string, unknown>[] = [];
    const offsets: number[] = [];
    let refused = false;
    globalThis.fetch = (async (input, init) => {
      const body = JSON.parse(String(init?.body));
      if (String(input).endsWith('/result')) {
        reports.push(body);
        return Response.json({});
      }
      if (body.events.length > 2) return new Response(null, { status: 413 });
      offsets.push(body.offset);
      if (body.offset === 2 && !refused) {
        refused = true;
        return new Response(null, { status: 503 });
      }
      stored.push(...body.events);
      return Response.json({});
    }) as typeof fetch;
    const client = new Client(shortTaskConfig);
    try {
      if (feed === 'run') await handleRun(shortTaskConfig, client, () => {}, shortRun);
      else
        await handleChat(shortTaskConfig, client, () => {}, {
          ...shortRun,
          threadId: 't',
          sessionId,
        });
      expect(reports).toEqual([expect.objectContaining({ status: 'success', attempt: 2 })]);
      if (feed === 'run') expect(reports[0].output).toBe('Done');
      expect(offsets).toEqual([0, 2, 2, 4]);
      expect(stored.map((e) => e.type)).toEqual([
        'RUN_STARTED',
        'TEXT_MESSAGE_START',
        'TEXT_MESSAGE_CONTENT',
        'TEXT_MESSAGE_END',
        'RUN_FINISHED',
      ]);
      expect(stored[2]).toMatchObject({ delta: 'Done' });
    } finally {
      globalThis.fetch = original;
    }
  });

  it(`retries the same ${feed} result when the server is temporarily unavailable`, async () => {
    const original = globalThis.fetch;
    const results: Record<string, unknown>[] = [];
    let starts = 0;
    globalThis.fetch = (async (input, init) => {
      const body = JSON.parse(String(init?.body));
      if (String(input).endsWith('/result')) {
        results.push(body);
        if (results.length === 1) return new Response('Unavailable', { status: 503 });
      } else if (body.events.some((event: AgUiEvent) => event.type === 'RUN_STARTED')) {
        starts++;
      }
      return Response.json({});
    }) as typeof fetch;
    const client = new Client(shortTaskConfig);
    try {
      if (feed === 'run') {
        await handleRun(shortTaskConfig, client, () => {}, { ...shortRun, sessionId });
      } else {
        await handleChat(shortTaskConfig, client, () => {}, {
          ...shortRun,
          threadId: 't',
          sessionId,
        });
      }
      expect(starts).toBe(1);
      expect(results).toHaveLength(2);
      expect(results[0]).toMatchObject({ status: 'success', attempt: 2 });
      if (feed === 'run') expect(results[0]).toMatchObject({ output: 'Done', sessionId });
      expect(results[1]).toEqual(results[0]);
    } finally {
      globalThis.fetch = original;
    }
  });
}

it('reads Retry-After from a proxy as a date or a delay in seconds', async () => {
  const request = spyOn(globalThis, 'fetch');
  const now = spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 0, 1));
  const client = new Client(shortTaskConfig);
  try {
    for (const [header, seconds] of [
      ['Thu, 01 Jan 2026 00:00:30 GMT', 30],
      ['1.5', 2],
      ['invalid', 0],
    ] as const) {
      request.mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { 'retry-after': header } }),
      );
      await expect(client.claim()).rejects.toMatchObject({ retryAfterSeconds: seconds });
    }
  } finally {
    now.mockRestore();
    request.mockRestore();
  }
});

for (const feed of ['run', 'chat']) {
  it(`waits out the key limit before retrying the last ${feed} upload`, async () => {
    const original = globalThis.fetch;
    const attempts: string[] = [];
    const delivered: string[] = [];
    let limitedUntil = 0;
    globalThis.fetch = (async (input, init) => {
      const body = JSON.parse(String(init?.body));
      const result = String(input).endsWith('/result');
      if (feed === 'run' ? result : !result && isFinalBatch(body)) {
        attempts.push(String(init?.body));
        if (!limitedUntil) limitedUntil = performance.now() + 950;
      }
      if (performance.now() < limitedUntil)
        return new Response('Slow down', { status: 429, headers: { 'retry-after': '1' } });
      if (result) delivered.push(body.status);
      return Response.json({});
    }) as typeof fetch;
    const client = new Client(shortTaskConfig);
    try {
      if (feed === 'run') await handleRun(shortTaskConfig, client, () => {}, shortRun);
      else
        await handleChat(shortTaskConfig, client, () => {}, {
          ...shortRun,
          threadId: 't',
          sessionId,
        });
      expect(delivered).toEqual(['success']);
      expect(attempts).toHaveLength(2);
      expect(attempts[1]).toBe(attempts[0]);
    } finally {
      globalThis.fetch = original;
    }
  });
}

for (const [status, expected] of [
  [404, ['success']],
  [503, ['success', 'success']],
  [400, ['success', 'failed']],
  [413, ['success', 'failed']],
  [422, ['success', 'failed']],
] as const) {
  it(`reports a failed run only for an invalid result on HTTP ${status}`, async () => {
    const original = globalThis.fetch;
    const results: string[] = [];
    globalThis.fetch = (async (input, init) => {
      if (!String(input).endsWith('/result')) return Response.json({});
      results.push(JSON.parse(String(init?.body)).status);
      return new Response('Refused', { status });
    }) as typeof fetch;
    try {
      await handleRun(shortTaskConfig, new Client(shortTaskConfig), () => {}, shortRun);
      expect(results).toEqual([...expected]);
    } finally {
      globalThis.fetch = original;
    }
  });
}

it('retries a transient final event failure before reporting the successful command once', async () => {
  const original = globalThis.fetch;
  const reports: Record<string, unknown>[] = [];
  const finalOffsets: number[] = [];
  globalThis.fetch = (async (input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(input).endsWith('/events') && isFinalBatch(body)) {
      finalOffsets.push(body.offset);
      if (finalOffsets.length === 1) return new Response('Temporary failure', { status: 503 });
    }
    if (String(input).endsWith('/result')) reports.push(body);
    return Response.json({ nextOffset: 100, truncated: false });
  }) as typeof fetch;
  try {
    await handleRun(shortTaskConfig, new Client(shortTaskConfig), () => {}, shortRun);
    expect(finalOffsets).toHaveLength(2);
    expect(finalOffsets[1]).toBe(finalOffsets[0]);
    expect(reports).toEqual([
      expect.objectContaining({ status: 'success', output: 'Done', attempt: 2 }),
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

it('reports a long plain text answer whole, leaving the cut to the instance', async () => {
  const original = globalThis.fetch;
  const reports: Record<string, unknown>[] = [];
  globalThis.fetch = (async (input, init) => {
    if (String(input).endsWith('/result')) reports.push(JSON.parse(String(init?.body)));
    return Response.json({ nextOffset: 0, truncated: false });
  }) as typeof fetch;
  const config = {
    ...shortTaskConfig,
    command: "printf 'START'; head -c 20000 /dev/zero | tr '\\000' x; printf 'END'",
  };
  try {
    await handleRun(config, new Client(config), () => {}, shortRun);
    expect(reports).toEqual([expect.objectContaining({ status: 'success' })]);
    const output = reports[0].output as string;
    expect(output).toBe(`START${'x'.repeat(20_000)}END`);
  } finally {
    globalThis.fetch = original;
  }
});

// 400 is a batch an older replica cannot read while an upgrade rolls out.
for (const status of [503, 400, 413]) {
  it(`warns about a final trace answered ${status} without replacing the command outcome`, async () => {
    const original = globalThis.fetch;
    const warning = spyOn(console, 'error').mockImplementation(() => {});
    const reports: Record<string, unknown>[] = [];
    let finalAttempts = 0;
    globalThis.fetch = (async (input, init) => {
      const body = JSON.parse(String(init?.body));
      if (String(input).endsWith('/events') && (status === 413 || isFinalBatch(body))) {
        finalAttempts++;
        return new Response('Refused', { status });
      }
      if (String(input).endsWith('/result')) reports.push(body);
      return Response.json({ nextOffset: 100, truncated: false });
    }) as typeof fetch;
    try {
      await handleRun(shortTaskConfig, new Client(shortTaskConfig), () => {}, shortRun);
      expect(finalAttempts).toBe(status === 413 ? 3 : 2);
      expect(reports).toEqual([
        expect.objectContaining({ status: 'success', output: 'Done', attempt: 2 }),
      ]);
      expect(warning).toHaveBeenCalledTimes(1);
      expect(warning.mock.calls[0]?.[0]).toContain('trace upload failed');
    } finally {
      globalThis.fetch = original;
      warning.mockRestore();
    }
  });
}

it('fails an answer when even one chat event exceeds the proxy limit', async () => {
  const original = globalThis.fetch;
  const reports: string[] = [];
  globalThis.fetch = (async (input, init) => {
    if (String(input).endsWith('/events')) return new Response(null, { status: 413 });
    reports.push(JSON.parse(String(init?.body)).status);
    return Response.json({});
  }) as typeof fetch;
  try {
    await handleChat(shortTaskConfig, new Client(shortTaskConfig), () => {}, {
      ...shortRun,
      threadId: 't',
      sessionId,
    });
    expect(reports).toEqual(['failed']);
  } finally {
    globalThis.fetch = original;
  }
});

it('keeps a run whose stored batch was answered as a failure', async () => {
  const original = globalThis.fetch;
  const stored: AgUiEvent[] = [];
  const reports: Record<string, unknown>[] = [];
  let answeredAsFailure = false;
  // The offset rule of appendRunEvents: an exact replay is fine, an overlap is refused.
  globalThis.fetch = (async (input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(input).endsWith('/result')) reports.push(body);
    if (!String(input).endsWith('/events')) return Response.json({});
    const { offset, events } = body as { offset: number; events: AgUiEvent[] };
    if (offset < stored.length && offset + events.length <= stored.length) {
      return Response.json({ nextOffset: stored.length, truncated: false });
    }
    if (offset !== stored.length) {
      return Response.json({ error: 'Unexpected trace offset' }, { status: 409 });
    }
    stored.push(...events);
    if (answeredAsFailure) return Response.json({ nextOffset: stored.length, truncated: false });
    answeredAsFailure = true;
    return new Response('Bad gateway', { status: 502 });
  }) as typeof fetch;
  const config: RunnerConfig = {
    ...shortTaskConfig,
    command: 'printf one; sleep 0.7; printf two; sleep 0.7; printf three',
  };
  try {
    await handleRun(config, new Client(config), () => {}, shortRun);
    expect(answeredAsFailure).toBe(true);
    expect(reports).toEqual([expect.objectContaining({ status: 'success', attempt: 2 })]);
    expect(stored.filter((event) => event.type === 'RUN_STARTED')).toHaveLength(1);
    expect(stored[stored.length - 1].type).toBe('RUN_FINISHED');
    const deltas = stored.filter((event) => event.type === 'TEXT_MESSAGE_CONTENT');
    expect(deltas.map((event) => event.delta).join('')).toBe('onetwothree');
  } finally {
    globalThis.fetch = original;
  }
}, 15_000);

it('does not retry or ignore a final event rejection for a stale attempt', async () => {
  const original = globalThis.fetch;
  let finalAttempts = 0;
  let reports = 0;
  globalThis.fetch = (async (input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(input).endsWith('/events') && isFinalBatch(body)) {
      finalAttempts++;
      return new Response('Active run attempt not found', { status: 404 });
    }
    if (String(input).endsWith('/result')) reports++;
    return Response.json({ nextOffset: 100, truncated: false });
  }) as typeof fetch;
  try {
    await expect(
      runTask(shortTaskConfig, new Client(shortTaskConfig), shortRun, new AbortController()),
    ).rejects.toMatchObject({
      status: 404,
    });
    expect(finalAttempts).toBe(1);
    expect(reports).toBe(0);
  } finally {
    globalThis.fetch = original;
  }
});

it('kills the command and reports nothing more once the server says the run was stopped', async () => {
  const original = globalThis.fetch;
  const paths: string[] = [];
  globalThis.fetch = (async (input) => {
    paths.push(new URL(String(input)).pathname);
    return Response.json({ nextOffset: 0, truncated: false, canceled: true });
  }) as typeof fetch;
  const config: RunnerConfig = { ...shortTaskConfig, command: 'printf one; sleep 10; printf two' };
  const logs: string[] = [];
  const started = Date.now();
  try {
    await handleRun(config, new Client(config), (line) => logs.push(line), shortRun);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(paths).toEqual(['/agent-runs/1/events']);
    expect(logs.at(-1)).toBe('run 1: stopped');
  } finally {
    globalThis.fetch = original;
  }
}, 15_000);

async function eventBodies(config: RunnerConfig, run: Run) {
  const original = globalThis.fetch;
  const bodies: Record<string, unknown>[] = [];
  globalThis.fetch = (async (input, init) => {
    if (String(input).endsWith('/events')) bodies.push(JSON.parse(String(init?.body)));
    return Response.json({ nextOffset: 100, truncated: false });
  }) as typeof fetch;
  try {
    await handleRun(config, new Client(config), () => {}, run);
  } finally {
    globalThis.fetch = original;
  }
  return bodies;
}

it('reports the session of a command that is not Codex once, with the events', async () => {
  const output = JSON.stringify({
    conversation_id: 'conv-1',
    event: 'result',
    result: { response: 'Done' },
  });
  const config: RunnerConfig = {
    ...shortTaskConfig,
    command: `printf '%s' '${output}'`,
    outputFormat: 'antigravity-stream-json',
  };
  const bodies = await eventBodies(config, shortRun);
  expect(bodies[0]).toMatchObject({ cliSessionId: 'conv-1' });
  expect(bodies[0]).not.toHaveProperty('sessionId');
  expect(bodies.slice(1).every((body) => !('cliSessionId' in body))).toBe(true);
});

it('does not report the session of a run that resumed one', async () => {
  const output = JSON.stringify({
    conversation_id: 'conv-1',
    event: 'result',
    result: { response: 'Done' },
  });
  const config: RunnerConfig = {
    ...shortTaskConfig,
    command: `printf '%s' '${output}'`,
    outputFormat: 'antigravity-stream-json',
  };
  const bodies = await eventBodies(config, { ...shortRun, sessionId: 'conv-1' });
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.every((body) => !('cliSessionId' in body))).toBe(true);
});

it('reports a Codex session as the trace session, not as the run session', async () => {
  const output = JSON.stringify({ type: 'thread.started', thread_id: sessionId });
  const config: RunnerConfig = {
    ...shortTaskConfig,
    command: `printf '%s' '${output}'`,
    outputFormat: 'codex-jsonl',
  };
  const bodies = await eventBodies(config, shortRun);
  expect(bodies[0]).toMatchObject({ sessionId });
  expect(bodies.every((body) => !('cliSessionId' in body))).toBe(true);
});

it('gives a resumed session the context of this run, for every preset without a flag for it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'itsaplan-resumed-context-'));
  const original = globalThis.fetch;
  const reported: string[] = [];
  globalThis.fetch = (async (input) => {
    reported.push(new URL(String(input)).pathname);
    return Response.json({ nextOffset: 0, truncated: false });
  }) as typeof fetch;
  const context = '## Who asked\nCarol (@carol) asked you.\n\n## Instructions\nAnswer in French.';
  try {
    for (const agent of ['codex', 'opencode', 'antigravity', 'copilot', 'mastracode'] as const) {
      const log = join(dir, `${agent}.log`);
      await writeFile(
        join(dir, PRESETS[agent].bin),
        `#!/bin/sh\nprintf '%s\\n' "$@" > "${log}"\n[ -t 0 ] || cat >> "${log}"\n`,
      );
      await chmod(join(dir, PRESETS[agent].bin), 0o755);
      const config: RunnerConfig = {
        ...shortTaskConfig,
        command: undefined,
        agent,
        env: { PATH: `${dir}:${process.env.PATH ?? ''}` },
      };
      await runTask(
        config,
        new Client(config),
        { ...shortRun, sessionId, prompt: 'Take another look.', systemPrompt: context },
        new AbortController(),
      );
      const seen = await readFile(log, 'utf8');
      expect(seen).toContain(sessionId);
      expect(seen).toContain(`${context}\n\nTake another look.`);
    }
    expect(reported.filter((path) => path.endsWith('/result'))).toHaveLength(5);
  } finally {
    globalThis.fetch = original;
    await rm(dir, { recursive: true, force: true });
  }
});

async function withPresetStub(
  agent: 'codex' | 'claude',
  outputFormat: RunnerConfig['outputFormat'],
  script: string,
  fn: (config: RunnerConfig, logPath: string) => Promise<void>,
) {
  const dir = await mkdtemp(join(tmpdir(), `itsaplan-${agent}-stub-`));
  const binPath = join(dir, agent);
  const logPath = join(dir, 'calls.log');
  await writeFile(binPath, `#!/bin/sh\n${script}\n`);
  await chmod(binPath, 0o755);
  const config: RunnerConfig = {
    name: '',
    url: 'http://plan.test',
    apiKey: 'test',
    agent,
    args: [],
    env: { PATH: `${dir}:${process.env.PATH ?? ''}`, CALL_LOG: logPath },
    concurrency: 1,
    pollIntervalMs: 1000,
    timeoutMs: 5000,
    outputFormat,
  };
  try {
    await fn(config, logPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const withCodexStub = (
  script: string,
  fn: (config: RunnerConfig, logPath: string) => Promise<void>,
) => withPresetStub('codex', 'codex-jsonl', script, fn);

it('falls back to a new session when resuming a missing session produces no work', async () => {
  const freshSession = '0199a213-81c0-7800-8aa1-bbab2a035a54';
  const script = `
printf '%s\\n' "$*" >> "$CALL_LOG"
prompt=$(cat)
if [ "$2" = "resume" ]; then
  printf 'session not found\\n' >&2
  exit 1
fi
printf '%s\\n' '{"type":"thread.started","thread_id":"${freshSession}"}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"msg","type":"agent_message","text":"Fresh"}}'
if ! printf '%s' "$prompt" | grep -q "System instructions"; then
  exit 2
fi
`;
  await withCodexStub(script, async (config, logPath) => {
    const original = globalThis.fetch;
    const posts: { path: string; body: Record<string, unknown> }[] = [];
    globalThis.fetch = (async (input, init) => {
      posts.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
      return Response.json({ nextOffset: 100, truncated: false });
    }) as typeof fetch;
    try {
      await handleRun(config, new Client(config), () => {}, {
        ...shortRun,
        sessionId,
        prompt: 'Continue',
        systemPrompt: 'System instructions',
      });
      const calls = (await readFile(logPath, 'utf8')).trim().split('\n');
      expect(calls).toHaveLength(2);
      expect(calls[0]).toContain(`exec resume ${sessionId}`);
      expect(calls[1]).not.toContain('resume');
      const eventsPosts = posts.filter((post) => post.path.endsWith('/events'));
      expect(eventsPosts[0].body).toMatchObject({ offset: 0, sessionId: freshSession });
      expect(
        eventsPosts
          .flatMap((post) => post.body.events as AgUiEvent[])
          .filter((event) => event.type === 'RUN_STARTED'),
      ).toHaveLength(1);
      expect(posts.at(-1)).toMatchObject({
        path: '/agent-runs/1/result',
        body: { status: 'success', output: 'Fresh', sessionId: freshSession },
      });
    } finally {
      globalThis.fetch = original;
    }
  });
});

it('does not retry in a new session after the resumed command produced work', async () => {
  const script = `
printf '%s\\n' "$*" >> "$CALL_LOG"
printf '%s\\n' '{"type":"item.completed","item":{"id":"t1","type":"command_execution","command":"ls","aggregated_output":"README.md"}}'
printf 'command failed\\n' >&2
exit 1
`;
  await withCodexStub(script, async (config, logPath) => {
    const original = globalThis.fetch;
    const reports: Record<string, unknown>[] = [];
    globalThis.fetch = (async (input, init) => {
      if (String(input).endsWith('/result')) reports.push(JSON.parse(String(init?.body)));
      return Response.json({ nextOffset: 100, truncated: false });
    }) as typeof fetch;
    try {
      await handleRun(config, new Client(config), () => {}, { ...shortRun, sessionId });
      const calls = (await readFile(logPath, 'utf8')).trim().split('\n');
      expect(calls).toHaveLength(1);
      expect(reports[0]).toMatchObject({ status: 'failed' });
      expect(reports[0]).not.toHaveProperty('sessionId');
    } finally {
      globalThis.fetch = original;
    }
  });
});

it('does not echo back a stale session when both resume and fresh attempts fail', async () => {
  const script = `
printf '%s\\n' "$*" >> "$CALL_LOG"
printf 'session not found\\n' >&2
exit 1
`;
  await withCodexStub(script, async (config, logPath) => {
    const original = globalThis.fetch;
    const reports: Record<string, unknown>[] = [];
    globalThis.fetch = (async (input, init) => {
      if (String(input).endsWith('/result')) reports.push(JSON.parse(String(init?.body)));
      return Response.json({ nextOffset: 100, truncated: false });
    }) as typeof fetch;
    try {
      await handleRun(config, new Client(config), () => {}, { ...shortRun, sessionId });
      const calls = (await readFile(logPath, 'utf8')).trim().split('\n');
      expect(calls).toHaveLength(2);
      expect(reports[0]).toMatchObject({ status: 'failed' });
      expect(reports[0]).not.toHaveProperty('sessionId');
    } finally {
      globalThis.fetch = original;
    }
  });
});

it('does not retry in a new session when Codex opened the session before failing', async () => {
  const script = `
printf '%s\\n' "$*" >> "$CALL_LOG"
printf '%s\\n' '{"type":"thread.started","thread_id":"${sessionId}"}'
printf '%s\\n' '{"type":"error","message":"Usage limit reached"}'
exit 1
`;
  await withCodexStub(script, async (config, logPath) => {
    const original = globalThis.fetch;
    const posts: { path: string; body: Record<string, unknown> }[] = [];
    globalThis.fetch = (async (input, init) => {
      posts.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
      return Response.json({ nextOffset: 100, truncated: false });
    }) as typeof fetch;
    try {
      await handleRun(config, new Client(config), () => {}, { ...shortRun, sessionId });
      const calls = (await readFile(logPath, 'utf8')).trim().split('\n');
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain(`exec resume ${sessionId}`);
      const eventsPost = posts.find((post) => post.path.endsWith('/events'));
      expect(eventsPost?.body).toMatchObject({ offset: 0, sessionId });
      expect(eventsPost?.body.events).toContainEqual(
        expect.objectContaining({ type: 'RUN_ERROR' }),
      );
      expect(posts.at(-1)).toMatchObject({
        path: '/agent-runs/1/result',
        body: { status: 'failed', sessionId },
      });
    } finally {
      globalThis.fetch = original;
    }
  });
});

it('still falls back to a new session when Claude Code reports a missing session', async () => {
  const freshSession = '0199a213-81c0-7800-8aa1-bbab2a035a54';
  const script = `
printf '%s\\n' "$*" >> "$CALL_LOG"
case " $* " in
  *" --resume "*)
    printf '%s\\n' '{"type":"result","is_error":true,"session_id":"${sessionId}","result":"No conversation found"}'
    exit 1
    ;;
esac
printf '%s\\n' '{"type":"result","is_error":false,"session_id":"${freshSession}","result":"Fresh"}'
`;
  await withPresetStub('claude', 'claude-stream-json', script, async (config, logPath) => {
    const original = globalThis.fetch;
    const posts: { path: string; body: Record<string, unknown> }[] = [];
    globalThis.fetch = (async (input, init) => {
      posts.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body)) });
      return Response.json({ nextOffset: 100, truncated: false });
    }) as typeof fetch;
    try {
      await handleRun(config, new Client(config), () => {}, {
        ...shortRun,
        sessionId,
        prompt: 'Continue',
        systemPrompt: 'System instructions',
      });
      const calls = (await readFile(logPath, 'utf8')).trim().split('\n');
      expect(calls).toHaveLength(2);
      expect(calls[0]).toContain(`--resume ${sessionId}`);
      expect(calls[1]).not.toContain('--resume');
      expect(posts.at(-1)).toMatchObject({
        path: '/agent-runs/1/result',
        body: { status: 'success', output: 'Fresh', sessionId: freshSession },
      });
    } finally {
      globalThis.fetch = original;
    }
  });
});
