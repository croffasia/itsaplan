import { describe, expect, it } from 'bun:test';
import type { AgUiEventBody } from '../../../model';
import { eventTimes, traceSpans, type StoredEvent } from '../../external-trace';

// A runner sends its events in batches, so the time a batch arrived is the same for all of
// them: the steps are timed by the stamps the runner put on each event.

const arrived = Date.parse('2026-12-18T10:00:10.000Z');

function stored(event: AgUiEventBody, receivedAt: number): StoredEvent {
  return { event, receivedAt: new Date(receivedAt).toISOString() };
}

const usage = (timestamp?: number): AgUiEventBody => ({
  type: 'CUSTOM',
  name: 'usage',
  value: { provider: 'anthropic', model: 'claude-opus-5-5', inputTokens: 10, outputTokens: 2 },
  ...(timestamp == null ? {} : { timestamp }),
});

describe('event times', () => {
  it('keeps the events of one batch apart on the api clock', () => {
    // The runner's clock is 5 minutes behind; the last event left as the batch did.
    const skew = -300_000;
    const times = eventTimes([
      stored({ type: 'RUN_STARTED', timestamp: arrived - 4000 + skew }, arrived),
      stored({ type: 'RUN_FINISHED', timestamp: arrived + skew }, arrived),
    ]);
    expect(times.map((time) => time.getTime())).toEqual([arrived - 4000, arrived]);
  });

  it('uses the arrival of the batch for an event with no stamp', () => {
    const times = eventTimes([stored({ type: 'RUN_STARTED' }, arrived)]);
    expect(times[0]!.getTime()).toBe(arrived);
  });

  it('keeps the times of earlier batches as later ones arrive', () => {
    const first = [
      stored({ type: 'RUN_STARTED', timestamp: arrived - 3000 }, arrived),
      stored(
        { type: 'TOOL_CALL_START', toolCallId: 't', toolCallName: 'x', timestamp: arrived - 1000 },
        arrived,
      ),
    ];
    const before = eventTimes(first).map((time) => time.getTime());
    const after = eventTimes([...first, stored(usage(arrived + 200), arrived + 300)]).map((time) =>
      time.getTime(),
    );
    expect(after.slice(0, 2)).toEqual(before);
    expect(after).toEqual([arrived - 2000, arrived, arrived + 300]);
  });

  it('never places an event after its batch arrived or long before it', () => {
    const times = eventTimes([
      stored({ type: 'RUN_STARTED', timestamp: arrived }, arrived),
      stored(
        { type: 'TEXT_MESSAGE_END', messageId: 'm', timestamp: arrived - 3_600_000 },
        arrived + 1000,
      ),
      stored({ type: 'RUN_FINISHED', timestamp: arrived + 3_600_000 }, arrived + 2000),
    ]);
    expect(times.map((time) => time.getTime())).toEqual([
      arrived,
      arrived + 1000 - 60_000,
      arrived + 2000,
    ]);
  });
});

describe('trace spans', () => {
  it('times tools by their stamps and starts a model call at what it got back', () => {
    const spans = traceSpans(
      [
        stored({ type: 'RUN_STARTED', timestamp: arrived - 9000 }, arrived),
        stored(
          {
            type: 'TOOL_CALL_START',
            toolCallId: 't1',
            toolCallName: 'list_issues',
            timestamp: arrived - 8000,
          },
          arrived,
        ),
        stored(usage(arrived - 7000), arrived),
        stored(
          {
            type: 'TOOL_CALL_RESULT',
            messageId: 'm',
            toolCallId: 't1',
            content: '[]',
            timestamp: arrived - 5000,
          },
          arrived,
        ),
        stored(usage(arrived - 2000), arrived),
        stored({ type: 'RUN_FINISHED', timestamp: arrived }, arrived),
      ],
      { traceId: 'trace', name: "agent run: 'worker'" },
    );
    const at = (time: Date | null | undefined) => (time ? time.getTime() - arrived : null);
    expect(
      spans.map((span) => [span.row.type, at(span.row.startedAt), at(span.row.endedAt)]),
    ).toEqual([
      ['agent_run', -9000, 0],
      ['tool_call', -8000, -5000],
      ['model_inference', -9000, -7000],
      ['model_inference', -5000, -2000],
    ]);
  });

  it('starts a call at its start when its tool ran before the call ended', () => {
    const spans = traceSpans(
      [
        stored({ type: 'RUN_STARTED', timestamp: arrived - 9000 }, arrived),
        stored(
          {
            type: 'TOOL_CALL_START',
            toolCallId: 't1',
            toolCallName: 'search',
            timestamp: arrived - 8000,
          },
          arrived,
        ),
        stored(
          {
            type: 'TOOL_CALL_RESULT',
            messageId: 'm',
            toolCallId: 't1',
            content: '[]',
            timestamp: arrived - 7500,
          },
          arrived,
        ),
        stored(usage(arrived - 7000), arrived),
        stored(usage(arrived - 1000), arrived),
        stored({ type: 'RUN_FINISHED', timestamp: arrived }, arrived),
      ],
      { traceId: 'trace', name: "agent run: 'worker'" },
    );
    const calls = spans.filter((span) => span.row.type === 'model_inference');
    const at = (time: Date | null | undefined) => (time ? time.getTime() - arrived : null);
    expect(calls.map((span) => [at(span.row.startedAt), at(span.row.endedAt)])).toEqual([
      [-9000, -7000],
      [-7000, -1000],
    ]);
  });
});
