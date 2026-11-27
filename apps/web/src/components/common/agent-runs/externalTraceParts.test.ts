import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { ExternalRunTrace } from '@/lib/api/endpoints/agents';
import { externalTraceParts } from './externalTraceParts';

it('keeps messages in order and joins each tool input, result and duration by its id', () => {
  const receivedAt = '2026-01-01T00:00:00Z';
  const resultAt = '2026-01-01T00:00:01.500Z';
  const events: ExternalRunTrace['events'] = [
    { type: 'TEXT_MESSAGE_CONTENT', delta: 'Looking ' },
    { type: 'TEXT_MESSAGE_CONTENT', delta: 'up' },
    { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'get_issue' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"id":' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '1}' },
  ].map((event) => ({ event, receivedAt }));
  events.push(
    {
      event: { type: 'TOOL_CALL_RESULT', toolCallId: 't1', content: 'Found' },
      receivedAt: resultAt,
    },
    { event: { type: 'TEXT_MESSAGE_CONTENT', delta: 'Done' }, receivedAt: resultAt },
  );
  assert.deepEqual(externalTraceParts(events), [
    { type: 'text', text: 'Looking up', receivedAt },
    {
      type: 'tool',
      toolCallId: 't1',
      toolName: 'get_issue',
      args: '{"id":1}',
      result: 'Found',
      receivedAt,
      durationMs: 1500,
    },
    { type: 'text', text: 'Done', receivedAt: resultAt },
  ]);
});

it('keeps reasoning apart from the answer and joins its deltas', () => {
  const receivedAt = '2026-01-01T00:00:00Z';
  const events: ExternalRunTrace['events'] = [
    { type: 'THINKING_TEXT_MESSAGE_START', messageId: 'm1' },
    { type: 'THINKING_TEXT_MESSAGE_CONTENT', delta: 'Check ' },
    { type: 'THINKING_TEXT_MESSAGE_CONTENT', delta: 'the file.' },
    { type: 'THINKING_TEXT_MESSAGE_END', messageId: 'm1' },
    { type: 'TEXT_MESSAGE_CONTENT', delta: 'Done' },
  ].map((event) => ({ event, receivedAt }));
  assert.deepEqual(externalTraceParts(events), [
    { type: 'thinking', text: 'Check the file.', receivedAt },
    { type: 'text', text: 'Done', receivedAt },
  ]);
});

it('keeps the error a run stopped with apart from its messages', () => {
  const receivedAt = '2026-01-01T00:00:00Z';
  const events: ExternalRunTrace['events'] = [
    { type: 'TEXT_MESSAGE_CONTENT', delta: 'Working' },
    { type: 'RUN_ERROR', message: 'Rate limited' },
  ].map((event) => ({ event, receivedAt }));
  assert.deepEqual(externalTraceParts(events), [
    { type: 'text', text: 'Working', receivedAt },
    { type: 'text', text: 'Rate limited', receivedAt, error: 'Rate limited' },
  ]);
});
