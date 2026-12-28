import { describe, it, expect } from 'bun:test';
import { AnswerStream, UsageReader, type AgUiEvent } from '../agui';

// The adapter is what a chat answer is read through, and the coding agents it reads
// print several shapes of the same thing, so the mapping is pinned here.

function collect() {
  const events: AgUiEvent[] = [];
  return {
    events,
    send: async (batch: AgUiEvent[]) => {
      events.push(...batch);
    },
  };
}

const types = (events: AgUiEvent[]) => events.map((e) => e.type);
const text = (events: AgUiEvent[]) =>
  events
    .filter((e) => e.type === 'TEXT_MESSAGE_CONTENT')
    .map((e) => (e as { delta: string }).delta)
    .join('');

const lines = (...values: object[]) => values.map((value) => `${JSON.stringify(value)}\n`).join('');

describe('answer stream', () => {
  it('reports plain output as one message', async () => {
    const sink = collect();
    const stream = new AnswerStream('text', 'chat:1:u:x', '7', sink.send);

    stream.write('Two things ');
    stream.write('are left.');
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(text(sink.events)).toBe('Two things are left.');
  });

  it('stamps every event with the time it was made', async () => {
    const sink = collect();
    const before = Date.now();
    const stream = new AnswerStream('text', 'chat:1:u:x', '7', sink.send);
    stream.write('Done.');
    await stream.finish();

    for (const event of sink.events) {
      expect(event.timestamp).toBeGreaterThanOrEqual(before);
      expect(event.timestamp).toBeLessThanOrEqual(Date.now());
    }
  });

  it('splits long text into events without splitting a surrogate pair', async () => {
    const sink = collect();
    const stream = new AnswerStream('text', 'chat:1:u:x', '7', sink.send);
    const output = `${'a'.repeat(11_999)}😀${'b'.repeat(100)}`;

    stream.write(output);
    await stream.finish();

    const deltas = sink.events
      .filter((e) => e.type === 'TEXT_MESSAGE_CONTENT')
      .map((e) => (e as { delta: string }).delta);
    expect(deltas).toHaveLength(2);
    for (const delta of deltas) {
      expect(delta.length).toBeLessThanOrEqual(12_000);
      // encodeURIComponent throws on half of a surrogate pair.
      expect(() => encodeURIComponent(delta)).not.toThrow();
    }
    expect(deltas.join('')).toBe(output);
  });

  it('ends a failed answer with what went wrong, keeping what was said', async () => {
    const sink = collect();
    const stream = new AnswerStream('text', 'chat:1:u:x', '7', sink.send);

    stream.write('Started, then ');
    await stream.fail('Command exited with 1');

    expect(types(sink.events).at(-1)).toBe('RUN_ERROR');
    expect(text(sink.events)).toBe('Started, then ');
  });

  it('keeps the final Claude message when only the earlier call streamed text', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'thread', '1', sink.send);
    const first = { type: 'text', text: 'Looking.' };
    stream.write(
      lines(
        {
          type: 'stream_event',
          event: { type: 'content_block_delta', delta: { type: 'text_delta', text: first.text } },
        },
        {
          type: 'assistant',
          message: { content: [first, { type: 'tool_use', id: 't1', name: 'Agent' }] },
        },
        { type: 'stream_event', event: { type: 'message_stop' } },
        {
          type: 'assistant',
          parent_tool_use_id: 't1',
          message: { content: [{ type: 'text', text: 'Subagent report.' }] },
        },
        {
          type: 'user',
          message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] },
        },
        { type: 'assistant', message: { content: [{ type: 'text', text: 'Done.' }] } },
        { type: 'result', result: 'Done.' },
      ),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Looking.Done.');
    expect(stream.answer()).toBe('Done.');
  });

  it('keeps a later Copilot answer that has no deltas', async () => {
    const sink = collect();
    const stream = new AnswerStream('copilot-json', 'thread', '1', sink.send);
    stream.write(
      lines(
        { type: 'assistant.message_delta', data: { messageId: 'm1', deltaContent: 'Check.' } },
        { type: 'assistant.message', data: { messageId: 'm1', content: 'Check.' } },
        { type: 'tool.execution_start', data: { toolCallId: 'call', toolName: 'view' } },
        {
          type: 'tool.execution_complete',
          data: { toolCallId: 'call', success: true, result: { content: 'ok' } },
        },
        { type: 'assistant.message', data: { messageId: 'm2', content: 'Done.' } },
      ),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Check.Done.');
    expect(stream.answer()).toBe('Done.');
  });

  it('matches Copilot deltas and repeated completions by message id', async () => {
    const sink = collect();
    const stream = new AnswerStream('copilot-json', 'thread', '1', sink.send);
    const reply = { type: 'assistant.message', data: { messageId: 'm2', content: 'Done.' } };
    stream.write(
      lines(
        { type: 'assistant.message_delta', data: { messageId: 'm1', deltaContent: 'Check.' } },
        { type: 'tool.execution_start', data: { toolCallId: 'call', toolName: 'view' } },
        reply,
        { type: 'assistant.message', data: { messageId: 'm1', content: 'Check.' } },
        reply,
      ),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Check.Done.');
    expect(stream.answer()).toBe('Done.');
  });

  it('keeps a repeated prefix in a new opencode text part after a tool', async () => {
    const sink = collect();
    const stream = new AnswerStream('opencode-json', 'thread', '1', sink.send);
    stream.write(
      lines(
        { part: { type: 'text', id: 'one', text: 'Status' } },
        { part: { type: 'tool', callID: 'call', state: { status: 'completed', output: 'ok' } } },
        { part: { type: 'text', id: 'two', text: 'Status' } },
        { part: { type: 'text', id: 'two', text: 'Status OK' } },
      ),
    );
    await stream.finish();

    expect(stream.answer()).toBe('Status OK');
  });

  it('reads the final pi text and context after a streamed tool request', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'thread', '1', sink.send, { usage: true });
    const reader = new UsageReader('pi-json');
    const output = lines(
      {
        type: 'message_update',
        usage: { input: 1, output: 2 },
        assistantMessageEvent: { type: 'text_delta', delta: 'Looking.' },
      },
      {
        type: 'message_end',
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: 'Looking.' },
            { type: 'toolCall', id: 'call', name: 'read' },
          ],
        },
      },
      { type: 'tool_execution_end', toolCallId: 'call', result: 'ok' },
      {
        type: 'message_end',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: 'Done.' }],
          usage: { input: 10, cacheRead: 25, cacheWrite: 5, output: 3 },
        },
      },
    );
    stream.write(output);
    reader.write(output);
    reader.end();
    await stream.finish();

    expect(text(sink.events)).toBe('Looking.Done.');
    expect(stream.answer()).toBe('Done.');
    expect(stream.contextUsage()).toEqual({ inputTokens: 40, outputTokens: 3 });
    expect(reader.value()).toEqual(stream.contextUsage());
  });

  it("reads Claude's stream as text and tool calls", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({ type: 'system', subtype: 'init' }),
        JSON.stringify({
          type: 'stream_event',
          event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Check' } },
        }),
        JSON.stringify({
          type: 'assistant',
          message: {
            content: [{ type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'ls' } }],
          },
        }),
        JSON.stringify({
          type: 'user',
          message: {
            content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'README.md' }],
          },
        }),
        JSON.stringify({
          type: 'stream_event',
          event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'ing done.' } },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    // The final text repeats the partials, so it is not appended a second time.
    expect(text(sink.events)).toBe('Checking done.');
  });

  it('answers with the text the agent ended on, after its last tool call', async () => {
    const stream = new AnswerStream('claude-stream-json', 'run-1', '1', collect().send);
    const delta = (text: string) =>
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text } },
      });
    stream.write(
      [
        delta('Reading the issue.'),
        JSON.stringify({
          type: 'assistant',
          message: { content: [{ type: 'tool_use', id: 't1', name: 'get_issue', input: {} }] },
        }),
        JSON.stringify({
          type: 'user',
          message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] },
        }),
        delta('Replied in the '),
        delta('thread.'),
        JSON.stringify({ type: 'result', result: 'Replied in the thread.' }),
        '',
      ].join('\n'),
    );
    await stream.finish();
    expect(stream.answer()).toBe('Replied in the thread.');
  });

  it("starts a paragraph at each of Claude's streamed text blocks", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'thread', '1', sink.send);
    const start = {
      type: 'stream_event',
      event: { type: 'content_block_start', content_block: { type: 'text', text: '' } },
    };
    const delta = (value: string) => ({
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: value } },
    });
    stream.write(
      lines(start, delta('Fixing the test.'), start, delta('I opened '), delta('the PR.')),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Fixing the test.\n\nI opened the PR.');
    expect(stream.answer()).toBe('Fixing the test.\n\nI opened the PR.');
  });

  it("starts a paragraph at each of Claude's text blocks when there are no partials", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'thread', '1', sink.send);
    const assistant = (value: string) => ({
      type: 'assistant',
      message: { content: [{ type: 'text', text: value }] },
    });
    stream.write(lines(assistant('Fixing the test.'), assistant('I opened the PR.')));
    await stream.finish();

    expect(text(sink.events)).toBe('Fixing the test.\n\nI opened the PR.');
  });

  it("adds no blank line to Claude's text around a tool call", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'thread', '1', sink.send);
    stream.write(
      lines(
        { type: 'assistant', message: { content: [{ type: 'text', text: 'Looking.' }] } },
        { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Read' }] } },
        { type: 'assistant', message: { content: [{ type: 'text', text: 'Done.' }] } },
      ),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Looking.Done.');
    expect(stream.answer()).toBe('Done.');
  });

  for (const [format, steps] of [
    [
      'claude-stream-json',
      [
        { type: 'assistant', message: { content: [{ type: 'text', text: 'Looking.' }] } },
        { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Read' }] } },
        {
          type: 'user',
          message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] },
        },
        { type: 'result', subtype: 'success', result: 'Done.' },
      ],
    ],
    [
      'antigravity-stream-json',
      [
        {
          event: 'step_update',
          step_update: { step_type: 'agent_response', text_delta: 'Looking.' },
        },
        {
          event: 'step_update',
          step_update: { step_type: 'tool', step_index: 2, tool_info: { output: 'ok' } },
        },
        { event: 'result', result: { status: 'SUCCESS', response: 'Done.' } },
      ],
    ],
  ] as const) {
    it(`keeps the ${format} answer reported only in the result after a tool call`, async () => {
      const sink = collect();
      const stream = new AnswerStream(format, 'thread', '1', sink.send);
      stream.write(lines(...steps));
      await stream.finish();

      expect(stream.answer()).toBe('Done.');
      expect(text(sink.events)).toBe('Looking.Done.');
    });
  }

  it('ignores Claude subagent results and a repeated final paragraph', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'thread', '1', sink.send);
    stream.write(
      lines(
        {
          type: 'assistant',
          message: { content: [{ type: 'tool_use', id: 't1', name: 'Agent' }] },
        },
        { type: 'result', parent_tool_use_id: 't1', result: 'Nested.' },
        { type: 'assistant', message: { content: [{ type: 'text', text: 'Done.' }] } },
        { type: 'result', result: 'Done.' },
      ),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Done.');
  });

  it('takes the final message when the command reported no partials', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      `${JSON.stringify({ type: 'result', subtype: 'success', result: 'All done.' })}\n`,
    );
    await stream.finish();

    expect(text(sink.events)).toBe('All done.');
  });

  it('shows output that is not the configured format as text', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write('not json at all\n');
    await stream.finish();

    expect(text(sink.events)).toBe('not json at all\n');
  });

  it("reads Codex's jsonl as text and shell calls", async () => {
    const sink = collect();
    const stream = new AnswerStream('codex-jsonl', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({ type: 'thread.started', thread_id: '01a00c82' }),
        JSON.stringify({ type: 'turn.started' }),
        JSON.stringify({
          type: 'item.completed',
          item: {
            id: 'item_0',
            type: 'command_execution',
            command: 'ls',
            aggregated_output: 'README.md',
          },
        }),
        JSON.stringify({
          type: 'item.completed',
          item: { id: 'item_1', type: 'agent_message', text: 'Checked.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(text(sink.events)).toBe('Checked.');
  });

  it("reads opencode's json, adding only what a re-sent part grew by", async () => {
    const sink = collect();
    const stream = new AnswerStream('opencode-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          type: 'message.part.updated',
          sessionID: 'ses_1',
          part: { type: 'text', text: 'Look' },
        }),
        JSON.stringify({
          type: 'message.part.updated',
          sessionID: 'ses_1',
          part: { type: 'text', text: 'Looking at it.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Looking at it.');
  });

  it('reports what an opencode tool call ended with', async () => {
    const sink = collect();
    const stream = new AnswerStream('opencode-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          sessionID: 'ses_1',
          part: {
            type: 'tool',
            callID: 'c1',
            tool: 'bash',
            state: { status: 'running', input: { command: 'ls' } },
          },
        }),
        JSON.stringify({
          sessionID: 'ses_1',
          part: {
            type: 'tool',
            callID: 'c1',
            tool: 'bash',
            state: { status: 'completed', input: { command: 'ls' }, output: 'README.md' },
          },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'RUN_FINISHED',
    ]);
    const result = sink.events.find((e) => e.type === 'TOOL_CALL_RESULT');
    expect((result as { content: string }).content).toBe('README.md');
  });

  it('reports what a failed opencode tool call said, once', async () => {
    const sink = collect();
    const stream = new AnswerStream('opencode-json', 'chat:1:u:x', '7', sink.send);

    const failed = JSON.stringify({
      sessionID: 'ses_1',
      part: {
        type: 'tool',
        callID: 'c1',
        tool: 'bash',
        state: { status: 'error', input: {}, error: 'exit 1' },
      },
    });
    stream.write([failed, failed, ''].join('\n'));
    await stream.finish();

    const results = sink.events.filter((e) => e.type === 'TOOL_CALL_RESULT');
    expect(results).toHaveLength(1);
    expect((results[0] as { content: string }).content).toBe('exit 1');
  });

  it("reads Antigravity's stream as text fragments and tool steps", async () => {
    const sink = collect();
    const stream = new AnswerStream('antigravity-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({ event: 'init', conversation_id: 'c3b6', init: { cwd: '/repo' } }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            conversation_id: 'c3b6',
            step_index: 2,
            state: 'ACTIVE',
            step_type: 'tool',
            tool_name: 'run_command',
            tool_info: { name: 'run_command', parameters: { CommandLine: 'ls' } },
          },
        }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            conversation_id: 'c3b6',
            step_index: 2,
            state: 'DONE',
            step_type: 'tool',
            tool_name: 'run_command',
            tool_info: {
              name: 'run_command',
              parameters: { CommandLine: 'ls' },
              output: 'README.md',
            },
          },
        }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            conversation_id: 'c3b6',
            step_index: 3,
            state: 'ACTIVE',
            step_type: 'agent_response',
            text_delta: 'One file',
          },
        }),
        JSON.stringify({
          event: 'step_update',
          step_update: {
            conversation_id: 'c3b6',
            step_index: 3,
            state: 'DONE',
            step_type: 'agent_response',
            text_delta: ' is left.',
          },
        }),
        JSON.stringify({
          event: 'result',
          result: { conversation_id: 'c3b6', status: 'SUCCESS', response: 'One file is left.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    // Every fragment is new, and the result repeats them rather than adding to them.
    expect(text(sink.events)).toBe('One file is left.');
    expect(stream.startedSession()).toBe('c3b6');
  });

  it('takes the Antigravity result as the answer when no fragment carried one', async () => {
    const sink = collect();
    const stream = new AnswerStream('antigravity-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      `${JSON.stringify({
        event: 'result',
        result: { conversation_id: 'c3b6', status: 'SUCCESS', response: 'Done.' },
      })}\n`,
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Done.');
    expect(stream.startedSession()).toBe('c3b6');
  });

  it("reads Copilot's json as text, tool calls and the session it closes with", async () => {
    const sink = collect();
    const stream = new AnswerStream('copilot-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          type: 'assistant.message_delta',
          data: { messageId: 'm1', deltaContent: 'Reading it' },
        }),
        JSON.stringify({
          type: 'assistant.message',
          data: {
            messageId: 'm1',
            content: 'Reading it',
            toolRequests: [{ toolCallId: 'call_1', name: 'view' }],
          },
        }),
        JSON.stringify({
          type: 'tool.execution_start',
          data: { toolCallId: 'call_1', toolName: 'view', arguments: { path: 'alpha.txt' } },
        }),
        JSON.stringify({
          type: 'tool.execution_complete',
          data: { toolCallId: 'call_1', success: true, result: { content: 'hello from alpha' } },
        }),
        JSON.stringify({
          type: 'assistant.message_delta',
          data: { messageId: 'm2', deltaContent: '. It says hello.' },
        }),
        JSON.stringify({ type: 'result', sessionId: 'c66bf000', exitCode: 0 }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    // The assistant message repeats the deltas, so it is not appended a second time.
    expect(text(sink.events)).toBe('Reading it. It says hello.');
    expect(stream.startedSession()).toBe('c66bf000');
  });

  it("reads pi's json as text, tool calls and the session header", async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({ type: 'session', version: 3, id: 'sess-9' }),
        JSON.stringify({
          type: 'message_update',
          usage: { input: 12, cacheRead: 80, output: 3 },
          assistantMessageEvent: { type: 'text_delta', delta: 'Looking' },
        }),
        JSON.stringify({
          type: 'tool_execution_start',
          toolCallId: 'call_1',
          toolName: 'read',
          args: { path: 'alpha.txt' },
        }),
        JSON.stringify({
          type: 'tool_execution_end',
          toolCallId: 'call_1',
          toolName: 'read',
          result: { content: [{ type: 'text', text: 'hello from alpha' }] },
          isError: false,
        }),
        JSON.stringify({
          type: 'message_update',
          usage: { input: 40, cacheRead: 80, output: 9 },
          assistantMessageEvent: { type: 'text_delta', delta: ' it over.' },
        }),
        JSON.stringify({
          type: 'message_end',
          message: { role: 'assistant', content: [{ type: 'text', text: 'Looking it over.' }] },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(text(sink.events)).toBe('Looking it over.');
    expect(stream.startedSession()).toBe('sess-9');
    expect(stream.contextUsage()).toEqual({ inputTokens: 120, outputTokens: 9 });
    const result = sink.events.find((e) => e.type === 'TOOL_CALL_RESULT');
    expect((result as { content: string }).content).toBe('hello from alpha');
  });

  it('reports the reasoning of a pi stream as steps, never as the answer', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send, { thinking: true });

    stream.write(
      [
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_delta', delta: 'Two ' },
        }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_delta', delta: 'times three.' },
        }),
        JSON.stringify({ type: 'message_update', assistantMessageEvent: { type: 'thinking_end' } }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'text_delta', delta: 'It is six.' },
        }),
        JSON.stringify({
          type: 'message_end',
          message: { role: 'assistant', content: [{ type: 'text', text: 'It is six.' }] },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'THINKING_TEXT_MESSAGE_START',
      'THINKING_TEXT_MESSAGE_CONTENT',
      'THINKING_TEXT_MESSAGE_END',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(text(sink.events)).toBe('It is six.');
    expect(stream.answer()).toBe('It is six.');
  });

  it("reads Claude's thinking deltas as steps of their own", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send, {
      thinking: true,
    });

    stream.write(
      [
        JSON.stringify({
          type: 'stream_event',
          event: {
            type: 'content_block_delta',
            delta: { type: 'thinking_delta', thinking: 'Hmm.' },
          },
        }),
        JSON.stringify({
          type: 'stream_event',
          event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Answer.' } },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'THINKING_TEXT_MESSAGE_START',
      'THINKING_TEXT_MESSAGE_CONTENT',
      'THINKING_TEXT_MESSAGE_END',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(stream.answer()).toBe('Answer.');
  });

  it('closes a reasoning step when a run ends before producing an answer', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send, { thinking: true });
    stream.write(
      JSON.stringify({
        type: 'message_update',
        assistantMessageEvent: { type: 'thinking_delta', delta: 'Still thinking.' },
      }),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'THINKING_TEXT_MESSAGE_START',
      'THINKING_TEXT_MESSAGE_CONTENT',
      'THINKING_TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(stream.answer()).toBe('');
  });

  it('keeps text said before the reasoning ahead of it when no flush came between', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { thinking: true });
    stream.write(
      [
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'text_delta', delta: 'Let me check.' },
        }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_delta', delta: 'Hmm.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'THINKING_TEXT_MESSAGE_START',
      'THINKING_TEXT_MESSAGE_CONTENT',
      'THINKING_TEXT_MESSAGE_END',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
  });

  it('reads a pi reasoning summary that arrives only with thinking_end', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { thinking: true });
    stream.write(
      [
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_end', content: 'Summed up.' },
        }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_delta', delta: 'Streamed.' },
        }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_end', content: 'Streamed.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    const reasoning = sink.events.flatMap((e) =>
      e.type === 'THINKING_TEXT_MESSAGE_CONTENT' ? [e.delta] : [],
    );
    expect(reasoning).toEqual(['Summed up.', 'Streamed.']);
  });

  it('does not repeat pi reasoning whose block text interrupted before thinking_end', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { thinking: true });
    const update = (event: object) =>
      JSON.stringify({ type: 'message_update', assistantMessageEvent: event });
    stream.write(
      [
        update({ type: 'thinking_delta', delta: 'Hmm.' }),
        update({ type: 'text_delta', delta: 'Six.' }),
        update({ type: 'thinking_end', content: 'Hmm.' }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    const reasoning = sink.events.flatMap((e) =>
      e.type === 'THINKING_TEXT_MESSAGE_CONTENT' ? [e.delta] : [],
    );
    expect(reasoning).toEqual(['Hmm.']);
  });

  it("reads pi's summary when only a part separator came as a delta", async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { thinking: true });
    const update = (event: object) =>
      JSON.stringify({ type: 'message_update', assistantMessageEvent: event });
    stream.write(
      [
        update({ type: 'thinking_delta', delta: '\n\n' }),
        update({ type: 'thinking_end', content: 'Summed up.' }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    const reasoning = sink.events.flatMap((e) =>
      e.type === 'THINKING_TEXT_MESSAGE_CONTENT' ? [e.delta] : [],
    );
    expect(reasoning.join('').trim()).toBe('Summed up.');
  });

  it('reads Claude reasoning of a later call that streamed no deltas', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'run-1', '1', sink.send, {
      thinking: true,
    });
    const partial = (event: object) => JSON.stringify({ type: 'stream_event', event });
    const assistant = (thinking: string) =>
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'thinking', thinking }] } });
    stream.write(
      [
        partial({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'A.' } }),
        assistant('A.'),
        partial({ type: 'message_stop' }),
        // The next call fell back to a reply without deltas.
        assistant('B.'),
        '',
      ].join('\n'),
    );
    await stream.finish();

    const reasoning = sink.events.flatMap((e) =>
      e.type === 'THINKING_TEXT_MESSAGE_CONTENT' ? [e.delta] : [],
    );
    expect(reasoning).toEqual(['A.', 'B.']);
  });

  it('sends no reasoning to a server that does not accept it', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send);
    stream.write(
      [
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'thinking_delta', delta: 'Hmm.' },
        }),
        JSON.stringify({ type: 'message_update', assistantMessageEvent: { type: 'thinking_end' } }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'text_delta', delta: 'Six.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
  });

  it("reports Claude's reasoning once when the assistant message repeats it", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send, {
      thinking: true,
    });
    // Claude Code sends the thinking block as an assistant message before the text starts.
    stream.write(
      [
        JSON.stringify({
          type: 'stream_event',
          event: {
            type: 'content_block_delta',
            delta: { type: 'thinking_delta', thinking: 'Hmm.' },
          },
        }),
        JSON.stringify({
          type: 'assistant',
          message: { content: [{ type: 'thinking', thinking: 'Hmm.' }] },
        }),
        JSON.stringify({
          type: 'assistant',
          message: { content: [{ type: 'tool_use', id: 't1', name: 'Read', input: {} }] },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    const reasoning = sink.events.flatMap((e) =>
      e.type === 'THINKING_TEXT_MESSAGE_CONTENT' ? [e.delta] : [],
    );
    expect(reasoning).toEqual(['Hmm.']);
  });

  it('splits long reasoning without splitting a surrogate pair', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send, { thinking: true });
    const thought = `${'a'.repeat(11_999)}😀${'b'.repeat(100)}`;
    stream.write(
      `${JSON.stringify({
        type: 'message_update',
        assistantMessageEvent: { type: 'thinking_delta', delta: thought },
      })}\n`,
    );
    await stream.finish();

    const deltas = sink.events.flatMap((e) =>
      e.type === 'THINKING_TEXT_MESSAGE_CONTENT' ? [e.delta] : [],
    );
    expect(deltas).toHaveLength(2);
    for (const delta of deltas) {
      expect(delta.length).toBeLessThanOrEqual(12_000);
      expect(() => encodeURIComponent(delta)).not.toThrow();
    }
    expect(deltas.join('')).toBe(thought);
  });

  it('ignores the user message_end pi emits before the assistant text', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          type: 'message_end',
          message: { role: 'user', content: [{ type: 'text', text: 'Reply with exactly: pong' }] },
        }),
        JSON.stringify({
          type: 'message_update',
          assistantMessageEvent: { type: 'text_delta', delta: 'pong' },
        }),
        JSON.stringify({
          type: 'message_end',
          message: { role: 'assistant', content: [{ type: 'text', text: 'pong' }] },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('pong');
  });

  it('takes the pi message_end text when no delta arrived', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      `${JSON.stringify({
        type: 'message_end',
        message: { role: 'assistant', content: [{ type: 'text', text: 'All done.' }] },
      })}\n`,
    );
    await stream.finish();

    expect(text(sink.events)).toBe('All done.');
  });

  it('keeps a long pi tool result inside the 32000 character chat limit', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'chat:1:u:x', '7', sink.send);
    const body = `HEAD${'x'.repeat(40_000)}TAIL`;

    stream.write(
      `${JSON.stringify({
        type: 'tool_execution_end',
        toolCallId: 'call_1',
        toolName: 'read',
        result: { content: [{ type: 'text', text: body }] },
        isError: false,
      })}\n`,
    );
    await stream.finish();

    const result = sink.events.find((event) => event.type === 'TOOL_CALL_RESULT') as {
      content: string;
    };
    expect(result.content.length).toBeLessThanOrEqual(32_000);
    expect(result.content.startsWith('HEAD')).toBe(true);
    expect(result.content).toContain('characters cut]');
    expect(result.content.endsWith('TAIL')).toBe(true);
  });

  it("reads Mastra Code's jsonl as text, tool calls and the thread it created", async () => {
    const sink = collect();
    const stream = new AnswerStream('mastracode-jsonl', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({ type: 'thread_created', thread: { id: 'ee394567' } }),
        JSON.stringify({ type: 'message_start', message: { id: 'u1', role: 'signal' } }),
        JSON.stringify({
          type: 'message_update',
          id: 'u1',
          event: { type: 'text-delta', delta: 'task' },
        }),
        JSON.stringify({ type: 'message_start', message: { id: 'a1', role: 'assistant' } }),
        JSON.stringify({
          type: 'message_update',
          id: 'a1',
          event: { type: 'text-delta', delta: 'Reading' },
        }),
        JSON.stringify({
          type: 'usage_update',
          usage: { promptTokens: 9000, completionTokens: 40 },
        }),
        JSON.stringify({
          type: 'tool_start',
          toolCallId: 'call_1',
          toolName: 'view',
          args: { path: 'a.txt' },
        }),
        JSON.stringify({ type: 'tool_end', toolCallId: 'call_1', result: 'hello', isError: false }),
        JSON.stringify({ type: 'message_start', message: { id: 'a2', role: 'assistant' } }),
        JSON.stringify({
          type: 'message_update',
          id: 'a2',
          event: { type: 'text-delta', delta: 'hello' },
        }),
        JSON.stringify({
          type: 'usage_update',
          usage: { promptTokens: 9100, completionTokens: 5 },
        }),
        JSON.stringify({
          type: 'result',
          status: 'completed',
          text: 'hello',
          threadId: 'ee394567',
        }),
        // The terminal reset Mastra Code writes to stdout as it exits, with no newline.
        '\x1b[?2004l\x1b[<u\x1b[>4;0m\x1b[?25h',
      ].join('\n'),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(text(sink.events)).toBe('Readinghello');
    expect(stream.answer()).toBe('hello');
    expect(stream.startedSession()).toBe('ee394567');
    expect(stream.contextUsage()).toEqual({ inputTokens: 9100, outputTokens: 5 });
    const result = sink.events.find((e) => e.type === 'TOOL_CALL_RESULT');
    expect((result as { content: string }).content).toBe('hello');
  });

  it('does not replay the Mastra Code transcript after the last tool call', async () => {
    const sink = collect();
    const stream = new AnswerStream('mastracode-jsonl', 'thread', '1', sink.send);
    stream.write(
      lines(
        { type: 'message_start', message: { id: 'a1', role: 'assistant' } },
        { type: 'message_update', id: 'a1', event: { type: 'text-delta', delta: 'Reading.' } },
        { type: 'tool_start', toolCallId: 't1', toolName: 'view' },
        { type: 'tool_end', toolCallId: 't1', result: 'ok' },
        { type: 'message_start', message: { id: 'a2', role: 'assistant' } },
        { type: 'message_update', id: 'a2', event: { type: 'text-delta', delta: 'Writing.' } },
        { type: 'tool_start', toolCallId: 't2', toolName: 'edit' },
        { type: 'tool_end', toolCallId: 't2', result: 'ok' },
        { type: 'result', status: 'completed', text: 'Reading.Writing.' },
      ),
    );
    await stream.finish();

    expect(text(sink.events)).toBe('Reading.Writing.');
    expect(stream.answer()).toBe('Writing.');
  });

  it('takes the Mastra Code result text, or its error, when no delta arrived', async () => {
    const answered = collect();
    const answeredStream = new AnswerStream('mastracode-jsonl', 'chat:1:u:x', '7', answered.send);
    answeredStream.write(
      `${JSON.stringify({ type: 'result', status: 'completed', text: 'Done.' })}\n`,
    );
    await answeredStream.finish();
    expect(text(answered.events)).toBe('Done.');

    const failed = collect();
    const failedStream = new AnswerStream('mastracode-jsonl', 'chat:1:u:x', '7', failed.send);
    failedStream.write(
      `${JSON.stringify({
        type: 'result',
        status: 'error',
        text: '',
        error: { name: 'ProviderAuthRequiredError', message: 'Anthropic sign-in expired.' },
      })}\n`,
    );
    await failedStream.fail('Command exited with 1');
    expect(text(failed.events)).toBe('Anthropic sign-in expired.');
  });

  it('reports what a denied Copilot tool call said', async () => {
    const sink = collect();
    const stream = new AnswerStream('copilot-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      `${JSON.stringify({
        type: 'tool.execution_complete',
        data: { toolCallId: 'call_1', success: false, result: null, error: { message: 'denied' } },
      })}\n`,
    );
    await stream.finish();

    const result = sink.events.find((e) => e.type === 'TOOL_CALL_RESULT');
    expect((result as { content: string }).content).toBe('denied');
  });

  it('ignores a line that parses to something other than an object', async () => {
    for (const format of [
      'claude-stream-json',
      'codex-jsonl',
      'opencode-json',
      'antigravity-stream-json',
      'copilot-json',
      'pi-json',
      'mastracode-jsonl',
    ] as const) {
      const sink = collect();
      const stream = new AnswerStream(format, 'chat:1:u:x', '7', sink.send);

      stream.write('null\n42\n');
      await stream.finish();

      expect(types(sink.events)).toEqual(['RUN_STARTED', 'RUN_FINISHED']);
    }
  });

  it('reports the session each format names, from its first line', async () => {
    const claude = collect();
    const claudeStream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', claude.send);
    claudeStream.write(
      `${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'abc' })}\n`,
    );
    expect(claudeStream.startedSession()).toBe('abc');

    const codex = collect();
    const codexStream = new AnswerStream('codex-jsonl', 'chat:1:u:x', '7', codex.send);
    codexStream.write(`${JSON.stringify({ type: 'thread.started', thread_id: '01a0' })}\n`);
    expect(codexStream.startedSession()).toBe('01a0');

    const opencode = collect();
    const opencodeStream = new AnswerStream('opencode-json', 'chat:1:u:x', '7', opencode.send);
    opencodeStream.write(`${JSON.stringify({ type: 'step.started', sessionID: 'ses_9' })}\n`);
    expect(opencodeStream.startedSession()).toBe('ses_9');

    const pi = collect();
    const piStream = new AnswerStream('pi-json', 'chat:1:u:x', '7', pi.send);
    piStream.write(`${JSON.stringify({ type: 'session', id: 'sess-9' })}\n`);
    expect(piStream.startedSession()).toBe('sess-9');
  });

  it('keeps the first session it saw when later lines name another', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(`${JSON.stringify({ type: 'system', session_id: 'first' })}\n`);
    stream.write(`${JSON.stringify({ type: 'assistant', session_id: 'second' })}\n`);

    expect(stream.startedSession()).toBe('first');
  });

  it('reports no session for a format that names none', async () => {
    const sink = collect();
    const stream = new AnswerStream('text', 'chat:1:u:x', '7', sink.send);

    stream.write('done\n');

    expect(stream.startedSession()).toBeNull();
  });
});

// The context size is what the chat shows as the size of the conversation, so what each
// command reports has to end up as the same pair of numbers, measured on the last model
// call and never summed over the calls an answer took.
describe('context size', () => {
  it("adds Claude's cache reads to the tokens read, and keeps the last call", async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          type: 'stream_event',
          event: {
            type: 'message_start',
            message: { usage: { input_tokens: 4, output_tokens: 1 } },
          },
        }),
        JSON.stringify({
          type: 'stream_event',
          event: { type: 'message_delta', usage: { output_tokens: 120 } },
        }),
        JSON.stringify({
          type: 'stream_event',
          event: {
            type: 'message_start',
            message: {
              usage: {
                input_tokens: 3000,
                cache_read_input_tokens: 40_000,
                cache_creation_input_tokens: 1945,
                output_tokens: 1,
              },
            },
          },
        }),
        JSON.stringify({
          type: 'stream_event',
          event: { type: 'message_delta', usage: { output_tokens: 300 } },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(stream.contextUsage()).toEqual({ inputTokens: 44_945, outputTokens: 300 });
  });

  it('takes the turn total Codex reports, the only number it has', async () => {
    const sink = collect();
    const stream = new AnswerStream('codex-jsonl', 'chat:1:u:x', '7', sink.send);

    stream.write(
      `${JSON.stringify({
        type: 'turn.completed',
        usage: { input_tokens: 46_356, cached_input_tokens: 20_000, output_tokens: 800 },
      })}\n`,
    );
    await stream.finish();

    expect(stream.contextUsage()).toEqual({ inputTokens: 46_356, outputTokens: 800 });
  });

  it("adds opencode's cache and reasoning counts to the tokens the last step read", async () => {
    const sink = collect();
    const stream = new AnswerStream('opencode-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          part: {
            type: 'step-finish',
            tokens: { input: 10, output: 20, cache: { read: 0, write: 0 } },
          },
        }),
        JSON.stringify({
          part: {
            type: 'step-finish',
            tokens: {
              input: 1200,
              output: 90,
              reasoning: 40,
              cache: { read: 30_000, write: 800 },
            },
          },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(stream.contextUsage()).toEqual({ inputTokens: 32_000, outputTokens: 130 });
  });

  it("adds Antigravity's cache reads and thinking tokens to the counts of its last step", async () => {
    const sink = collect();
    const stream = new AnswerStream('antigravity-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(
      [
        JSON.stringify({
          event: 'step_update',
          step_update: {
            step_index: 1,
            step_type: 'agent_response',
            usage: {
              input_tokens: 2000,
              cache_read_tokens: 18_000,
              output_tokens: 250,
              thinking_tokens: 60,
            },
          },
        }),
        // The closing result carries the total of the turn; taking it would report the
        // steps added up instead of the context.
        JSON.stringify({
          event: 'result',
          usage: { input_tokens: 90_000, output_tokens: 4000 },
          result: { conversation_id: 'c3b6', response: 'Done.' },
        }),
        '',
      ].join('\n'),
    );
    await stream.finish();

    expect(stream.contextUsage()).toEqual({ inputTokens: 20_000, outputTokens: 310 });
  });

  it('says Copilot reports no context size, rather than saying nothing', async () => {
    const sink = collect();
    const stream = new AnswerStream('copilot-json', 'chat:1:u:x', '7', sink.send);

    stream.write(`${JSON.stringify({ type: 'result', sessionId: 'abc' })}\n`);
    await stream.finish();

    expect(stream.contextUsage()).toBeNull();
  });

  it('reports nothing for an answer that said nothing about its context', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'chat:1:u:x', '7', sink.send);

    stream.write(`${JSON.stringify({ type: 'result', result: 'Done.' })}\n`);
    await stream.finish();

    expect(stream.contextUsage()).toBeUndefined();
  });
});

// A run streams nothing to a chat, so it reads the counts straight off the command's
// output. The chat's stream owns a reader of the same kind, which the tests above cover.
describe('usage of a run', () => {
  it('reads the counts across the chunks the output arrived in', () => {
    const reader = new UsageReader('claude-stream-json');
    const line = JSON.stringify({
      type: 'stream_event',
      event: { type: 'message_start', message: { usage: { input_tokens: 8000 } } },
    });

    reader.write(line.slice(0, 30));
    reader.write(`${line.slice(30)}\n`);
    // A last line the command wrote without a newline still counts.
    reader.write(
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'message_delta', usage: { output_tokens: 120 } },
      }),
    );
    reader.end();

    expect(reader.value()).toEqual({ inputTokens: 8000, outputTokens: 120 });
  });

  it('reports nothing for an output that said nothing about its counts', () => {
    const reader = new UsageReader('codex-jsonl');
    reader.write(`${JSON.stringify({ type: 'thread.started', thread_id: '01a0' })}\n`);
    reader.end();
    expect(reader.value()).toBeUndefined();
  });

  it('says Copilot reports no counts, rather than saying nothing', () => {
    const reader = new UsageReader('copilot-json');
    reader.write('{"type":"result"}\n');
    reader.end();
    expect(reader.value()).toBeNull();
  });

  it('reads nothing from the plain output of a command with no format', () => {
    const reader = new UsageReader('text');
    reader.write('Done.\n');
    reader.end();
    expect(reader.value()).toBeUndefined();
  });
});

describe('model calls', () => {
  const calls = (events: AgUiEvent[]) =>
    events.flatMap((event) => (event.type === 'CUSTOM' ? [event.value] : []));

  it('reports each Claude call once it stops, with its model and the cache it read', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'run-1', '1', sink.send, {
      usage: true,
    });
    const event = (body: object) => ({ type: 'stream_event', event: body });
    stream.write(
      lines(
        event({
          type: 'message_start',
          message: {
            model: 'claude-sonnet-4-5-20250929',
            usage: {
              input_tokens: 10,
              cache_read_input_tokens: 900,
              cache_creation_input_tokens: 90,
              output_tokens: 1,
            },
          },
        }),
        event({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Done.' } }),
        event({ type: 'message_delta', usage: { output_tokens: 42 } }),
        event({ type: 'message_stop' }),
      ),
    );
    await stream.finish();

    expect(calls(sink.events)).toEqual([
      {
        provider: 'anthropic',
        model: 'claude-sonnet-4-5-20250929',
        inputTokens: 1000,
        outputTokens: 42,
        cacheReadTokens: 900,
        cacheWriteTokens: 90,
      },
    ]);
    // The text the call wrote goes out ahead of it.
    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'CUSTOM',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
  });

  it('reports a pi call from the assistant message it ends on, and not from its repeats', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { usage: true });
    const message = {
      role: 'assistant',
      provider: 'openai',
      model: 'gpt-5',
      content: [],
      usage: { input: 100, output: 20, cacheRead: 400, cacheWrite: 0 },
    };
    stream.write(
      lines(
        { type: 'message_end', message: { role: 'user', content: [] } },
        { type: 'message_end', message },
        { type: 'turn_end', message },
        { type: 'agent_end', messages: [message] },
      ),
    );
    await stream.finish();

    expect(calls(sink.events)).toEqual([
      {
        provider: 'openai',
        model: 'gpt-5',
        inputTokens: 500,
        outputTokens: 20,
        cacheReadTokens: 400,
        cacheWriteTokens: 0,
      },
    ]);
  });

  it('opens the tools a pi call asked for before the counts of that call', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { usage: true });
    const message = {
      role: 'assistant',
      provider: 'openai',
      model: 'gpt-5',
      content: [{ type: 'toolCall', id: 'call-1', name: 'read', arguments: { path: 'a.md' } }],
      usage: { input: 10, output: 2 },
    };
    stream.write(
      lines(
        { type: 'message_end', message },
        { type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'read', args: {} },
        { type: 'tool_execution_end', toolCallId: 'call-1', result: 'text' },
      ),
    );
    await stream.finish();

    expect(types(sink.events)).toEqual([
      'RUN_STARTED',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'CUSTOM',
      'TOOL_CALL_RESULT',
      'RUN_FINISHED',
    ]);
    expect(sink.events.find((e) => e.type === 'TOOL_CALL_ARGS')).toMatchObject({
      delta: '{"path":"a.md"}',
    });
  });

  it('reports each Claude Code subagent call once, apart from the main conversation', async () => {
    const sink = collect();
    const stream = new AnswerStream('claude-stream-json', 'run-1', '1', sink.send, {
      usage: true,
    });
    const usage = {
      input_tokens: 4,
      cache_read_input_tokens: 50,
      cache_creation_input_tokens: 6,
      output_tokens: 8,
    };
    const subagent = (content: object[]) => ({
      type: 'assistant',
      parent_tool_use_id: 'task-1',
      message: { id: 'msg-sub', model: 'claude-haiku-5-5', usage, content },
    });
    stream.write(
      lines(
        subagent([{ type: 'thinking', thinking: 'Plan' }]),
        subagent([{ type: 'tool_use', id: 'tool-1', name: 'Read', input: {} }]),
        { type: 'user', parent_tool_use_id: 'task-1', message: { content: [] } },
      ),
    );
    await stream.finish();

    expect(calls(sink.events)).toEqual([
      {
        provider: 'anthropic',
        model: 'claude-haiku-5-5',
        inputTokens: 60,
        outputTokens: 8,
        cacheReadTokens: 50,
        cacheWriteTokens: 6,
      },
    ]);
    expect(stream.contextUsage()).toBeUndefined();
  });

  it('reports each opencode step, and a Mastra Code step with the model it changed to', async () => {
    const opencode = collect();
    const steps = new AnswerStream('opencode-json', 'run-1', '1', opencode.send, { usage: true });
    steps.write(
      lines({
        type: 'step_finish',
        part: {
          type: 'step-finish',
          tokens: { input: 10, output: 5, reasoning: 3, cache: { read: 80, write: 10 } },
        },
      }),
    );
    await steps.finish();
    expect(calls(opencode.events)).toEqual([
      { inputTokens: 100, outputTokens: 8, cacheReadTokens: 80, cacheWriteTokens: 10 },
    ]);

    const mastra = collect();
    const stream = new AnswerStream('mastracode-jsonl', 'run-1', '1', mastra.send, {
      usage: true,
    });
    stream.write(
      lines(
        { type: 'model_changed', modelId: 'anthropic/claude-sonnet-4-5' },
        {
          type: 'usage_update',
          usage: { promptTokens: 300, completionTokens: 7, cachedInputTokens: 200 },
        },
      ),
    );
    await stream.finish();
    expect(calls(mastra.events)).toEqual([
      {
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
        inputTokens: 300,
        outputTokens: 7,
        cacheReadTokens: 200,
        cacheWriteTokens: 0,
      },
    ]);
  });

  it('names the model of a Mastra Code call on a resumed thread from its assistant message', async () => {
    const sink = collect();
    const stream = new AnswerStream('mastracode-jsonl', 'run-1', '1', sink.send, { usage: true });
    stream.write(
      lines(
        {
          type: 'message_start',
          message: {
            id: 'm1',
            role: 'assistant',
            content: { metadata: { modelId: 'gpt-5', provider: 'openai' } },
          },
        },
        { type: 'usage_update', usage: { promptTokens: 30, completionTokens: 2 } },
      ),
    );
    await stream.finish();
    expect(calls(sink.events)).toEqual([
      {
        provider: 'openai',
        model: 'gpt-5',
        inputTokens: 30,
        outputTokens: 2,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    ]);
  });

  it('sends no model calls to a server that does not accept them', async () => {
    const sink = collect();
    const stream = new AnswerStream('opencode-json', 'run-1', '1', sink.send);
    stream.write(
      lines({
        type: 'step_finish',
        part: { type: 'step-finish', tokens: { input: 1, output: 1 } },
      }),
    );
    await stream.finish();
    expect(calls(sink.events)).toEqual([]);
    expect(stream.contextUsage()).toEqual({ inputTokens: 1, outputTokens: 1 });
  });

  it('reports no calls for a Codex turn, whose total spans the whole session', async () => {
    const sink = collect();
    const stream = new AnswerStream('codex-jsonl', 'run-1', '1', sink.send, { usage: true });
    stream.write(lines({ type: 'turn.completed', usage: { input_tokens: 9, output_tokens: 1 } }));
    await stream.finish();
    expect(calls(sink.events)).toEqual([]);
  });

  it('leaves out a model name longer than the server takes', async () => {
    const sink = collect();
    const stream = new AnswerStream('pi-json', 'run-1', '1', sink.send, { usage: true });
    stream.write(
      lines({
        type: 'message_end',
        message: { role: 'assistant', model: 'm'.repeat(201), usage: { input: 1, output: 1 } },
      }),
    );
    await stream.finish();
    expect(calls(sink.events)).toEqual([
      { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
    ]);
  });
});
