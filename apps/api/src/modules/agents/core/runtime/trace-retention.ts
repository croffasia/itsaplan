import type { AnyExportedSpan } from '@mastra/core/observability';
import { db, agentRun, agentRunTrace, agentTrace, agentTraceSpan, aiAgent } from '@repo/db';
import { and, sql, type SQL } from 'drizzle-orm';
import { getAgentSettings } from '#modules/settings/service';
import { NO_RESULT, closeAttempts } from '../../runner/external-trace';
import { writeBatch } from './trace-exporter';

const BATCH = 200;
const MAX_BATCHES = 50;

// Deletes in batches, so one run of the job never holds a long lock.
async function deleteInBatches(statement: SQL): Promise<number> {
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const removed = await db.execute(statement);
    const count = (removed as unknown as { count?: number }).count ?? 0;
    deleted += count;
    if (count === 0) break;
  }
  return deleted;
}

// Turns into spans the external attempts that still hold their events once nothing more
// can arrive: an attempt a run ended on, if closing it failed, and one its runner abandoned.
// The transcripts recorded before spans existed are among them, and are not counted.
async function closeEndedAttempts(): Promise<void> {
  const ended = sql`(${agentRun.status} <> 'pending' OR ${agentRunTrace.attempt} < ${agentRun.attempts})`;
  // An attempt that fails to close keeps its events: each batch starts past the last one read,
  // so such attempts do not fill every batch.
  let after: SQL | undefined;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const tried = await closeAttempts(and(ended, after), { counted: false, limit: BATCH });
    const last = tried.at(-1);
    if (!last || tried.length < BATCH) break;
    after = sql`(${agentRunTrace.runId}, ${agentRunTrace.attempt}) > (${last.runId}, ${last.attempt})`;
  }
}

// An external run deleted while its agent worked, with its issue, project or schedule, took
// its events along, and nothing closes its trace. Its open steps end at its last one. An
// internal agent ends its own trace whatever happens to the run.
async function closeOrphanedTraces(): Promise<void> {
  await db.execute(sql`
    UPDATE ${agentTraceSpan} s
    SET ended_at = last.at,
        error = CASE WHEN s.parent_span_id IS NULL
          THEN ${JSON.stringify({ message: NO_RESULT })}::jsonb ELSE s.error END
    FROM ${agentTrace} t
    JOIN ${aiAgent} a ON a.id = t.agent_id AND a.kind = 'external'
    CROSS JOIN LATERAL (
      SELECT max(coalesce(c.ended_at, c.started_at)) AS at
      FROM ${agentTraceSpan} c WHERE c.trace_id = t.id
    ) last
    WHERE s.trace_id = t.id
      AND s.ended_at IS NULL
      AND t.run_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ${agentRun} r WHERE r.id = t.run_id)
  `);
}

const DAY_MS = 24 * 60 * 60 * 1000;

type MastraSpanRow = {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  name: string;
  spanType: string;
  attributes: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  input: unknown;
  output: unknown;
  error: unknown;
  started_at: string;
  ended_at: string | null;
};

// The spans an api of the version before wrote to Mastra's table during a rolling upgrade,
// after the migration that copied that table. Each is written as the exporter writes a span.
// It leaves Mastra's table once it has ended, or a day after it started, when no run can
// still be working on it: an ended span is never changed again.
async function copyMastraSpans(): Promise<void> {
  const [table] = await db.execute<{ present: boolean }>(
    sql`SELECT to_regclass('public.mastra_ai_spans') IS NOT NULL AS present`,
  );
  if (!table?.present) return;
  const rows = await db.execute<MastraSpanRow>(sql`
    SELECT "traceId", "spanId", "parentSpanId", name, "spanType", attributes, metadata,
           input, output, error,
           coalesce("startedAtZ", "startedAt" AT TIME ZONE 'UTC') AS started_at,
           coalesce("endedAtZ", "endedAt" AT TIME ZONE 'UTC') AS ended_at
      FROM mastra_ai_spans
     ORDER BY started_at
     LIMIT 5000
  `);
  if (rows.length === 0) return;
  // The raw driver hands a timestamp back as text.
  const spans = rows.map(
    (row) =>
      ({
        id: row.spanId,
        traceId: row.traceId,
        parentSpanId: row.parentSpanId ?? undefined,
        name: row.name,
        type: row.spanType,
        startTime: new Date(row.started_at),
        endTime: row.ended_at ? new Date(row.ended_at) : undefined,
        input: row.input,
        output: row.output,
        errorInfo: row.error ?? undefined,
        attributes: row.attributes ?? undefined,
        metadata: row.metadata ?? undefined,
      }) as unknown as AnyExportedSpan,
  );
  await writeBatch(spans);
  const dayAgo = Date.now() - DAY_MS;
  const done = rows.filter(
    (row) => row.ended_at != null || new Date(row.started_at).getTime() < dayAgo,
  );
  if (done.length === 0) return;
  await db.execute(sql`
    DELETE FROM mastra_ai_spans
     WHERE ("traceId", "spanId") IN (${sql.join(
       done.map((row) => sql`(${row.traceId}, ${row.spanId})`),
       sql`, `,
     )})
  `);
}

// Zero days keeps all traces. Pending external runs are never pruned.
export async function pruneAgentTraces(): Promise<number> {
  // A batch that cannot be copied stays in Mastra's table and does not stop the cleanup.
  await copyMastraSpans().catch((error: unknown) =>
    console.error('[agent-traces] could not copy the spans in Mastra’s table:', error),
  );
  await closeEndedAttempts();
  await closeOrphanedTraces();
  const { traceRetentionDays } = await getAgentSettings();
  if (traceRetentionDays <= 0) return 0;
  const cutoff = sql`now() - make_interval(days => ${traceRetentionDays})`;
  const transcripts = await deleteInBatches(sql`
    DELETE FROM ${agentRunTrace}
    WHERE (run_id, attempt) IN (
      SELECT t.run_id, t.attempt FROM ${agentRunTrace} t
      INNER JOIN ${agentRun} r ON r.id = t.run_id
      WHERE r.status <> 'pending'
        AND coalesce(r.finished_at, r.created_at) < ${cutoff}
      LIMIT ${BATCH}
    )
  `);
  const traces = await deleteInBatches(sql`
    DELETE FROM ${agentTrace}
    WHERE id IN (SELECT id FROM ${agentTrace} WHERE started_at < ${cutoff} LIMIT ${BATCH})
  `);
  return transcripts + traces;
}
