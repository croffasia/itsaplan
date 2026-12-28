import type { AnyExportedSpan, TracingEvent } from '@mastra/core/observability';
import { BaseExporter } from '@mastra/observability';
import { agentTrace, agentTraceSpan, db, team } from '@repo/db';
import { inArray, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { setTimeout as sleep } from 'node:timers/promises';
import { pgErrorCode, storable } from '#shared/lib';

// Writes the spans Mastra emits for an internal agent's work into agent_trace and
// agent_trace_span. The root span carries, in its metadata, what the work belongs to (see
// prepareRun in index.ts): that becomes the trace row. A trace whose root names no agent
// and team is not ours and is not written, nor are its spans.
//
// Every event carries the whole span as it stands, so each write is an upsert of the
// latest state. The events are queued in the order Mastra emits them and written one batch
// at a time: a span is never written before its trace, nor an older state over a newer one.
// The steps of a running agent are shown live, so a batch is written at once, not on a timer,
// and the queue of the project a run works in is told within a second.

export type TraceRow = typeof agentTrace.$inferInsert;
export type SpanRow = typeof agentTraceSpan.$inferInsert;

const intOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null;

// A model's provider, such as an OpenAI-compatible endpoint a member set up, reports any
// number. One that the integer column cannot hold would fail the whole batch, with the
// steps of every team in it.
const MAX_TOKENS = 2_147_483_647;
const tokensOf = (value: unknown): number | null => {
  const tokens = intOf(value);
  return tokens != null && tokens >= 0 && tokens <= MAX_TOKENS ? tokens : null;
};

const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? storable(value) : null;

function objectOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

// The value as plain JSON, without the characters Postgres cannot store (see storable). A
// value JSON cannot hold, such as a BigInt, is dropped.
function jsonOf(value: unknown): unknown {
  if (value == null) return null;
  try {
    return storable(JSON.parse(JSON.stringify(value)));
  } catch {
    return null;
  }
}

function traceRow(span: AnyExportedSpan): TraceRow | null {
  const meta = span.metadata ?? {};
  const teamId = intOf(meta.teamId);
  const agentId = intOf(meta.agentId);
  if (teamId == null || agentId == null) return null;
  const projectId = intOf(meta.projectId);
  const worked = Array.isArray(meta.projectIds)
    ? meta.projectIds.map(intOf).filter((id) => id != null)
    : [];
  return {
    id: span.traceId,
    teamId,
    agentId,
    projectId,
    projectIds: projectId != null ? [projectId] : worked,
    // A chat answer carries Mastra's own run id, a UUID, which is no run of ours.
    runId: intOf(meta.runId),
    trigger: textOf(meta.trigger),
    issueId: intOf(meta.issueId),
    scheduleId: intOf(meta.scheduleId),
    userId: textOf(meta.userId),
    requestedByUserId: textOf(meta.requestedByUserId),
    startedAt: span.startTime,
  };
}

function spanRow(span: AnyExportedSpan): SpanRow {
  const attributes = objectOf(span.attributes);
  const call = span.type === 'model_inference';
  const usage = objectOf(attributes.usage);
  const cached = objectOf(usage.inputDetails);
  return {
    traceId: span.traceId,
    spanId: span.id,
    parentSpanId: span.parentSpanId ?? null,
    type: span.type,
    name: storable(span.name),
    startedAt: span.startTime,
    endedAt: span.endTime ?? null,
    input: jsonOf(span.input),
    output: jsonOf(span.output),
    error: jsonOf(span.errorInfo),
    attributes: jsonOf(span.attributes),
    provider: call ? (textOf(attributes.provider) ?? textOf(span.provider)) : null,
    model: call ? (textOf(attributes.model) ?? textOf(span.model)) : null,
    inputTokens: call ? tokensOf(usage.inputTokens) : null,
    outputTokens: call ? tokensOf(usage.outputTokens) : null,
    cacheReadTokens: call ? tokensOf(cached.cacheRead) : null,
    cacheWriteTokens: call ? tokensOf(cached.cacheWrite) : null,
  };
}

// The new value, or the stored one when the new state does not carry it.
function kept(column: PgColumn): SQL {
  const name = sql.identifier(column.name);
  return sql`coalesce(excluded.${name}, ${agentTraceSpan}.${name})`;
}

// Rows per insert, well under the 65,535 parameters Postgres takes in one statement.
const CHUNK = 1000;

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < rows.length; at += CHUNK) out.push(rows.slice(at, at + CHUNK));
  return out;
}

// A team or a trace deleted between the check for it and the write fails the whole insert
// on its foreign key. The write is tried once more, and the check then leaves it out.
async function againIfParentGone<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (pgErrorCode(error) !== '23503') throw error;
    return write();
  }
}

// Also writes the traces of external agents (runner/external-trace.ts). A trace keeps
// whether it is counted as it was first written.
export function writeTraces(rows: TraceRow[]): Promise<void> {
  return againIfParentGone(() => insertTraces(rows));
}

async function insertTraces(rows: TraceRow[]): Promise<void> {
  if (rows.length === 0) return;
  // A team deleted while its agent ran has taken its traces with it.
  const teams = await db
    .select({ id: team.id })
    .from(team)
    .where(inArray(team.id, [...new Set(rows.map((row) => row.teamId))]));
  const live = new Set(teams.map((row) => row.id));
  const values = rows.filter((row) => live.has(row.teamId));
  // The projects of a chat across projects grow while it runs (see route-tools.ts), and an
  // external attempt learns its session and may run past the transcript's cap.
  for (const chunk of chunks(values)) {
    await db
      .insert(agentTrace)
      .values(chunk)
      .onConflictDoUpdate({
        target: agentTrace.id,
        set: {
          projectIds: sql`excluded.project_ids`,
          sessionId: sql`coalesce(${agentTrace.sessionId}, excluded.session_id)`,
          truncated: sql`${agentTrace.truncated} OR excluded.truncated`,
        },
      });
  }
}

// Says the projects of the queued runs whose spans it wrote.
export function writeSpans(rows: SpanRow[]): Promise<Set<number>> {
  return againIfParentGone(() => insertSpans(rows));
}

async function insertSpans(rows: SpanRow[]): Promise<Set<number>> {
  const projects = new Set<number>();
  if (rows.length === 0) return projects;
  const traces = await db
    .select({ id: agentTrace.id, runId: agentTrace.runId, projectId: agentTrace.projectId })
    .from(agentTrace)
    .where(inArray(agentTrace.id, [...new Set(rows.map((row) => row.traceId))]));
  const ours = new Set(traces.map((row) => row.id));
  for (const trace of traces) {
    if (trace.runId != null && trace.projectId != null) projects.add(trace.projectId);
  }
  for (const chunk of chunks(rows.filter((row) => ours.has(row.traceId)))) {
    await db
      .insert(agentTraceSpan)
      .values(chunk)
      .onConflictDoUpdate({
        target: [agentTraceSpan.traceId, agentTraceSpan.spanId],
        set: {
          name: sql`excluded.name`,
          endedAt: kept(agentTraceSpan.endedAt),
          input: kept(agentTraceSpan.input),
          output: kept(agentTraceSpan.output),
          error: kept(agentTraceSpan.error),
          attributes: kept(agentTraceSpan.attributes),
          provider: kept(agentTraceSpan.provider),
          model: kept(agentTraceSpan.model),
          inputTokens: kept(agentTraceSpan.inputTokens),
          outputTokens: kept(agentTraceSpan.outputTokens),
          cacheReadTokens: kept(agentTraceSpan.cacheReadTokens),
          cacheWriteTokens: kept(agentTraceSpan.cacheWriteTokens),
        },
      });
  }
  return projects;
}

export async function writeBatch(spans: AnyExportedSpan[]): Promise<Set<number>> {
  // One row per span, its latest state: an upsert cannot touch a row twice.
  const latest = new Map<string, AnyExportedSpan>();
  for (const span of spans) latest.set(`${span.traceId}:${span.id}`, span);
  const traces: TraceRow[] = [];
  const rows: SpanRow[] = [];
  for (const span of latest.values()) {
    if (span.parentSpanId == null) {
      const trace = traceRow(span);
      if (trace) traces.push(trace);
    }
    rows.push(spanRow(span));
  }
  await writeTraces(traces);
  return writeSpans(rows);
}

const TELL_MS = 1000;
const WRITE_TRIES = 3;
const RETRY_MS = 500;

export class TraceExporter extends BaseExporter {
  name = 'itsaplan-traces';
  #queue: AnyExportedSpan[] = [];
  #writing: Promise<void> | null = null;
  // Projects whose queue is told of new steps once the timer fires, so a run that streams
  // does not move the queue's marker on every batch.
  #changed = new Set<number>();
  #telling: ReturnType<typeof setTimeout> | null = null;

  protected async _exportTracingEvent(event: TracingEvent): Promise<void> {
    this.#queue.push(event.exportedSpan);
    this.#writing ??= this.#drain();
  }

  async #drain(): Promise<void> {
    while (this.#queue.length > 0) await this.#write(this.#queue.splice(0));
    this.#writing = null;
    if (this.#changed.size > 0 && !this.#telling) {
      this.#telling = setTimeout(() => void this.#tell(), TELL_MS);
      this.#telling.unref();
    }
  }

  // A database that dropped a connection or failed over takes the batch on a later try: the
  // writes are upserts. A batch it still refuses is logged and dropped.
  async #write(batch: AnyExportedSpan[]): Promise<void> {
    for (let tried = 1; ; tried++) {
      try {
        for (const projectId of await writeBatch(batch)) this.#changed.add(projectId);
        return;
      } catch (error) {
        if (tried < WRITE_TRIES) {
          await sleep(RETRY_MS * tried);
          continue;
        }
        this.logger.error('Could not write agent trace spans', { error, spans: batch.length });
        return;
      }
    }
  }

  async #tell(): Promise<void> {
    if (this.#telling) clearTimeout(this.#telling);
    this.#telling = null;
    const projects = [...this.#changed];
    this.#changed.clear();
    for (const projectId of projects) {
      try {
        await db.execute(sql`SELECT bump_rev(${'runner-queue:' + projectId}, ${projectId})`);
      } catch (error) {
        this.logger.error('Could not announce agent trace spans', { error, projectId });
      }
    }
  }

  async flush(): Promise<void> {
    while (this.#writing) await this.#writing;
    if (this.#telling) await this.#tell();
  }

  async shutdown(): Promise<void> {
    await this.flush();
  }
}
