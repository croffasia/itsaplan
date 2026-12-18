import { createHash } from 'node:crypto';
import { agentRun, agentRunTrace, aiAgent, db } from '@repo/db';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { getAgentSettings } from '#modules/settings/service';
import { writeSpans, writeTraces, type SpanRow } from '../core/runtime/trace-exporter';
import type { AgUiEventBody } from '../model';

// The steps of an external agent's work, written as spans to the tables an internal agent's
// are written to, so the steps view, Usage and the budgets read one shape for both. They are
// built from the AG-UI events the runner reports. What a trace belongs to comes from the
// api's own rows, so a runner cannot write steps for another team.
//
// One trace per attempt of a run and one per chat answer. Its ids are derived, so writing the
// same events again updates the spans instead of adding to them. A span's id is the place of
// its first event, so steps that share a time read back in the order they happened.

export interface StoredEvent {
  event: AgUiEventBody;
  receivedAt: string;
}

export interface TraceRoot {
  traceId: string;
  name: string;
  // Set once the work has ended. Without a time, it ended with its last event.
  close?: { at?: Date; error: string | null };
}

// A span, and the last event that changed it.
export interface BuiltSpan {
  row: SpanRow;
  touched: number;
}

// The reason an attempt ends with when its runner stopped reporting before it ended.
export const NO_RESULT = 'Runner did not report a result';

export function traceIdOf(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 32);
}

function spanIdOf(index: number): string {
  return (index + 1).toString(16).padStart(16, '0');
}

const ROOT_SPAN_ID = spanIdOf(-1);

// How much earlier than its batch arrived an event can be placed. A batch normally leaves
// within seconds of its events; the bound keeps a wrong runner clock from moving a model
// call out of the period Usage counts it in.
const MAX_DELAY_MS = 60_000;

// When each event happened, on the api's clock. The runner's clock offset is taken from the
// first batch, whose last stamp left with it, so a step keeps the times it was first written
// with as later batches arrive. No event is placed after its batch arrived. An event with no
// stamp, from an older runner, happened when its batch arrived.
export function eventTimes(events: StoredEvent[]): Date[] {
  const received = events.map((stored) => Date.parse(stored.receivedAt));
  let offset: number | null = null;
  for (const [index, { event }] of events.entries()) {
    if (received[index] !== received[0]) break;
    if (event.timestamp != null) offset = received[index]! - event.timestamp;
  }
  return events.map(({ event }, index) => {
    const arrived = received[index]!;
    if (event.timestamp == null || offset == null) return new Date(arrived);
    return new Date(Math.min(arrived, Math.max(arrived - MAX_DELAY_MS, event.timestamp + offset)));
  });
}

// Mastra's names: `agent run: '<name>'` for the work and `chunk: '<type>'` for a piece of what
// the model wrote, with the same chunkType, so the steps view reads both kinds alike.
export function rootName(username: string): string {
  return `agent run: '${username}'`;
}

type UsageValue = Extract<AgUiEventBody, { type: 'CUSTOM' }>['value'];

function usageFields(value: UsageValue): Partial<SpanRow> {
  return {
    type: 'model_inference',
    name: value.model ? `llm: '${value.model}'` : 'llm',
    attributes: {
      provider: value.provider ?? null,
      model: value.model ?? null,
      usage: {
        inputTokens: value.inputTokens,
        outputTokens: value.outputTokens,
        inputDetails: {
          cacheRead: value.cacheReadTokens ?? null,
          cacheWrite: value.cacheWriteTokens ?? null,
        },
      },
    },
    provider: value.provider ?? null,
    model: value.model ?? null,
    inputTokens: value.inputTokens,
    outputTokens: value.outputTokens,
    cacheReadTokens: value.cacheReadTokens ?? null,
    cacheWriteTokens: value.cacheWriteTokens ?? null,
  };
}

// The spans of the work the events record: the root, then one per stretch of text between
// other steps, per block of reasoning, per tool call and per model call the runner reported
// the tokens of.
export function traceSpans(events: StoredEvent[], root: TraceRoot): BuiltSpan[] {
  if (events.length === 0) return [];
  const times = eventTimes(events);
  const timeOf = (index: number) => times[index]!;
  const spans: BuiltSpan[] = [];
  const tools = new Map<string, BuiltSpan>();
  let text: BuiltSpan | null = null;
  let thinking: BuiltSpan | null = null;
  let ended: { at: Date; error: string | null } | null = null;
  // A model call starts when the agent last got something back: the start of the work, the
  // end of the call before it, or the result of a tool an earlier call asked for. Claude Code
  // runs a tool while the call that asked for it is still streaming, so that call's own tool
  // results do not move its start.
  let callStart = timeOf(0);
  let calls = 0;
  const askedIn = new Map<string, number>();

  const open = (index: number, fields: Partial<SpanRow>): BuiltSpan => {
    const span: BuiltSpan = {
      row: {
        traceId: root.traceId,
        spanId: spanIdOf(index),
        parentSpanId: ROOT_SPAN_ID,
        type: '',
        name: '',
        startedAt: timeOf(index),
        endedAt: null,
        ...fields,
      },
      touched: index,
    };
    spans.push(span);
    return span;
  };
  const chunk = (index: number, chunkType: 'text' | 'reasoning') =>
    open(index, {
      type: 'model_chunk',
      name: `chunk: '${chunkType}'`,
      attributes: { chunkType },
      output: { text: '' },
    });
  const append = (span: BuiltSpan, delta: string, index: number) => {
    (span.row.output as { text: string }).text += delta;
    span.row.endedAt = timeOf(index);
    span.touched = index;
  };

  for (const [index, { event }] of events.entries()) {
    switch (event.type) {
      case 'TEXT_MESSAGE_CONTENT':
        text ??= chunk(index, 'text');
        append(text, event.delta, index);
        break;
      case 'THINKING_TEXT_MESSAGE_START':
        text = null;
        thinking = chunk(index, 'reasoning');
        break;
      case 'THINKING_TEXT_MESSAGE_CONTENT':
        text = null;
        thinking ??= chunk(index, 'reasoning');
        append(thinking, event.delta, index);
        break;
      case 'THINKING_TEXT_MESSAGE_END':
        thinking = null;
        break;
      case 'TOOL_CALL_START':
        text = null;
        askedIn.set(event.toolCallId, calls);
        tools.set(
          event.toolCallId,
          open(index, { type: 'tool_call', name: `tool: '${event.toolCallName}'`, input: '' }),
        );
        break;
      case 'TOOL_CALL_ARGS': {
        const tool = tools.get(event.toolCallId);
        if (!tool) break;
        tool.row.input = `${tool.row.input as string}${event.delta}`;
        tool.touched = index;
        break;
      }
      case 'TOOL_CALL_RESULT': {
        const tool = tools.get(event.toolCallId);
        if (!tool) break;
        tool.row.output = event.content;
        tool.row.endedAt = timeOf(index);
        tool.touched = index;
        if ((askedIn.get(event.toolCallId) ?? calls) < calls) callStart = timeOf(index);
        break;
      }
      case 'CUSTOM':
        text = null;
        open(index, {
          ...usageFields(event.value),
          startedAt: callStart,
          endedAt: timeOf(index),
        });
        callStart = timeOf(index);
        calls += 1;
        break;
      case 'RUN_FINISHED':
      case 'RUN_ERROR':
        ended ??= {
          at: timeOf(index),
          error: event.type === 'RUN_ERROR' ? event.message : null,
        };
        break;
    }
  }

  const last = events.length - 1;
  const closedAt = root.close ? (root.close.at ?? timeOf(last)) : null;
  // A run that ended in error after its runner finished the command reports the error.
  const error = ended?.error ?? root.close?.error ?? null;
  if (closedAt) for (const span of spans) span.row.endedAt ??= closedAt;
  spans.unshift({
    row: {
      traceId: root.traceId,
      spanId: ROOT_SPAN_ID,
      parentSpanId: null,
      type: 'agent_run',
      name: root.name,
      startedAt: timeOf(0),
      endedAt: ended?.at ?? closedAt,
      error: error ? { message: error } : null,
    },
    touched: last,
  });
  return spans;
}

// Whether work that starts now is counted in Usage and the budgets.
export async function countsExternalWork(): Promise<boolean> {
  return (await getAgentSettings()).countExternalAgents;
}

// Writes the trace of one attempt from the events it holds: the spans the events from
// `fromIndex` on changed, or all of them once it is closed. Closing also empties the
// events, which the spans hold from then on. `counted` applies only to a trace written for
// the first time; by default it follows the instance setting.
export async function writeAttemptSpans(
  runId: number,
  attempt: number,
  opts: { fromIndex?: number; close?: TraceRoot['close']; counted?: boolean },
): Promise<void> {
  const key = and(eq(agentRunTrace.runId, runId), eq(agentRunTrace.attempt, attempt));
  const [row] = await db
    .select({
      events: agentRunTrace.events,
      sessionId: agentRunTrace.sessionId,
      truncated: agentRunTrace.truncated,
      agentId: agentRun.agentId,
      teamId: aiAgent.teamId,
      username: aiAgent.username,
      projectId: agentRun.projectId,
      trigger: agentRun.trigger,
      issueId: agentRun.issueId,
      scheduleId: agentRun.scheduleId,
      requestedByUserId: agentRun.requestedByUserId,
    })
    .from(agentRunTrace)
    .innerJoin(agentRun, eq(agentRun.id, agentRunTrace.runId))
    .innerJoin(aiAgent, eq(aiAgent.id, agentRun.agentId))
    .where(key);
  if (!row) return;
  const events = row.events as StoredEvent[];
  if (events.length > 0) {
    const traceId = traceIdOf(`run:${runId}:${attempt}`);
    await writeTraces([
      {
        id: traceId,
        teamId: row.teamId,
        agentId: row.agentId,
        projectId: row.projectId,
        projectIds: [row.projectId],
        runId,
        trigger: row.trigger,
        issueId: row.issueId,
        scheduleId: row.scheduleId,
        requestedByUserId: row.requestedByUserId,
        counted: opts.counted ?? (await countsExternalWork()),
        sessionId: row.sessionId,
        truncated: row.truncated,
        startedAt: eventTimes(events)[0]!,
      },
    ]);
    const spans = traceSpans(events, {
      traceId,
      name: rootName(row.username),
      close: opts.close,
    });
    const from = opts.close ? 0 : (opts.fromIndex ?? 0);
    await writeSpans(spans.filter((span) => span.touched >= from).map((span) => span.row));
  }
  if (opts.close) await db.update(agentRunTrace).set({ events: [] }).where(key);
}

// Closes the attempts `where` picks that still hold events, at most `limit` of them in key
// order, and returns the ones it tried. The attempt a run ended on ends as the run did; an
// earlier one, or one of a run still waiting, was abandoned by its runner. One that fails to
// close is logged and keeps its events, so the cleanup job closes it later; the run's own end
// goes on.
export async function closeAttempts(
  where: SQL | undefined,
  opts: { counted?: boolean; limit?: number } = {},
): Promise<{ runId: number; attempt: number }[]> {
  const query = db
    .select({
      runId: agentRunTrace.runId,
      attempt: agentRunTrace.attempt,
      status: agentRun.status,
      attempts: agentRun.attempts,
      lastError: agentRun.lastError,
      finishedAt: agentRun.finishedAt,
    })
    .from(agentRunTrace)
    .innerJoin(agentRun, eq(agentRun.id, agentRunTrace.runId))
    .where(and(sql`jsonb_array_length(${agentRunTrace.events}) > 0`, where))
    .orderBy(agentRunTrace.runId, agentRunTrace.attempt);
  const rows = opts.limit ? await query.limit(opts.limit) : await query;
  for (const row of rows) {
    const endedRun = row.status !== 'pending' && row.attempt === row.attempts;
    try {
      await writeAttemptSpans(row.runId, row.attempt, {
        counted: opts.counted,
        close: endedRun
          ? { at: row.finishedAt ?? undefined, error: endReason(row) }
          : { error: NO_RESULT },
      });
    } catch (error) {
      console.error(`[agent-runner] run ${row.runId} could not close its trace:`, error);
    }
  }
  return rows;
}

// A stopped run ends without an error, as an internal agent's does: usage counts no error
// for it.
function endReason(run: { status: string; lastError: string | null }): string | null {
  if (run.status === 'failed') return run.lastError ?? 'Run failed';
  return null;
}
