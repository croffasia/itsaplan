import { agentTrace, agentTraceSpan, db } from '@repo/db';
import { and, asc, count, desc, eq, isNull, or, type SQL } from 'drizzle-orm';
import { toIso } from '../helpers/dates';
import type { AgentRunTrigger } from '../../model';

// Read side of the traces trace-exporter.ts and runner/external-trace.ts write: one trace
// per attempt of a run and per chat answer, holding a span for the work and one for every
// model call, tool call and piece of text or reasoning inside it.

// The trace of one run, as the list shows it.
export interface TraceSummary {
  traceId: string;
  name: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  projectId: number | null;
  // The queued run this traced, and what triggered it. Null for a trace of the test
  // chat, which is queued nowhere.
  runId: number | null;
  trigger: AgentRunTrigger | null;
  issueId: number | null;
  sessionUrl: string | null;
  truncated: boolean;
}

// One step of a trace: the run itself, a model call, or a tool call.
export interface TraceSpan {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  type: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  input: unknown;
  output: unknown;
  error: unknown;
  // What the span itself reports: the model and its token counts for a model call,
  // the arguments for a tool call.
  attributes: unknown;
}

function durationOf(startedAt: Date, endedAt: Date | null): number | null {
  return endedAt == null ? null : endedAt.getTime() - startedAt.getTime();
}

// A span holds no status of its own: it is derived from its error and its end.
function statusOf(span: { error: unknown; endedAt: Date | null }): string {
  if (span.error != null) return 'error';
  return span.endedAt ? 'success' : 'running';
}

const summaryColumns = {
  traceId: agentTrace.id,
  projectId: agentTrace.projectId,
  runId: agentTrace.runId,
  trigger: agentTrace.trigger,
  issueId: agentTrace.issueId,
  sessionId: agentTrace.sessionId,
  truncated: agentTrace.truncated,
  name: agentTraceSpan.name,
  error: agentTraceSpan.error,
  startedAt: agentTraceSpan.startedAt,
  endedAt: agentTraceSpan.endedAt,
};

type SummaryRow = {
  traceId: string;
  projectId: number | null;
  runId: number | null;
  trigger: string | null;
  issueId: number | null;
  sessionId: string | null;
  truncated: boolean;
  name: string;
  error: unknown;
  startedAt: Date;
  endedAt: Date | null;
};

function toSummary(row: SummaryRow): TraceSummary {
  return {
    traceId: row.traceId,
    name: row.name,
    status: statusOf(row),
    startedAt: toIso(row.startedAt),
    endedAt: row.endedAt ? toIso(row.endedAt) : null,
    durationMs: durationOf(row.startedAt, row.endedAt),
    projectId: row.projectId,
    runId: row.runId,
    trigger: row.trigger as AgentRunTrigger | null,
    issueId: row.issueId,
    sessionUrl: row.sessionId ? `codex://threads/${row.sessionId}` : null,
    truncated: row.truncated,
  };
}

// A chat answer carries the member who chatted, and its spans hold what they wrote, so like
// the chat thread itself its trace is theirs alone: the team's owner reads it no more than
// anyone else.
function readableBy(viewerId: string): SQL | undefined {
  return or(isNull(agentTrace.userId), eq(agentTrace.userId, viewerId));
}

// The viewer's chat answers that no one project holds: a chat across projects, and every chat
// with an external agent. A member who does not run the team names no project to read them.
function ownChatsWithoutProject(viewerId: string): SQL | undefined {
  return and(eq(agentTrace.userId, viewerId), isNull(agentTrace.projectId));
}

export async function isOwnChatWithoutProject(traceId: string, viewerId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: agentTrace.id })
    .from(agentTrace)
    .where(and(eq(agentTrace.id, traceId), ownChatsWithoutProject(viewerId)));
  return row != null;
}

const rootSpan = and(
  eq(agentTraceSpan.traceId, agentTrace.id),
  isNull(agentTraceSpan.parentSpanId),
);

// One page of the agent's traces the viewer may read, newest first, optionally only
// those of one project or only the viewer's own chats that no project holds.
export async function listAgentTraces(
  agentId: number,
  viewerId: string,
  opts: { projectId?: number; ownChats?: boolean; limit: number; offset: number },
): Promise<{ items: TraceSummary[]; total: number }> {
  const where = and(
    eq(agentTrace.agentId, agentId),
    readableBy(viewerId),
    opts.projectId != null ? eq(agentTrace.projectId, opts.projectId) : undefined,
    opts.ownChats ? ownChatsWithoutProject(viewerId) : undefined,
  );
  const [rows, [counted]] = await Promise.all([
    db
      .select(summaryColumns)
      .from(agentTrace)
      .innerJoin(agentTraceSpan, rootSpan)
      .where(where)
      .orderBy(desc(agentTrace.startedAt), desc(agentTrace.id))
      .limit(opts.limit)
      .offset(opts.offset),
    db.select({ total: count() }).from(agentTrace).innerJoin(agentTraceSpan, rootSpan).where(where),
  ]);
  return { items: rows.map(toSummary), total: counted?.total ?? 0 };
}

// Every span of one trace, oldest first, or null when the trace is not this agent's or
// is another person's chat: either reads as missing rather than as refused.
export async function getAgentTrace(
  agentId: number,
  traceId: string,
  viewerId: string,
): Promise<{ trace: TraceSummary; spans: TraceSpan[] } | null> {
  const [root] = await db
    .select(summaryColumns)
    .from(agentTrace)
    .innerJoin(agentTraceSpan, rootSpan)
    .where(and(eq(agentTrace.id, traceId), eq(agentTrace.agentId, agentId), readableBy(viewerId)));
  if (!root) return null;
  const rows = await db
    .select()
    .from(agentTraceSpan)
    .where(eq(agentTraceSpan.traceId, traceId))
    .orderBy(asc(agentTraceSpan.startedAt), asc(agentTraceSpan.spanId));
  const spans = rows.map((span) => ({
    spanId: span.spanId,
    parentSpanId: span.parentSpanId,
    name: span.name,
    type: span.type,
    status: statusOf(span),
    startedAt: toIso(span.startedAt),
    endedAt: span.endedAt ? toIso(span.endedAt) : null,
    durationMs: durationOf(span.startedAt, span.endedAt),
    input: span.input,
    output: span.output,
    error: span.error,
    attributes: span.attributes,
  }));
  return { trace: toSummary(root), spans };
}

// Retries share a queued run id, and each attempt records a trace. One is picked by its id,
// by its place among the recorded attempts (oldest is 1), or else the latest. It links to
// the attempt before it. A run on no issue, such as a cron schedule's, records no issue id.
export async function getRunTrace(
  agentId: number,
  runId: number,
  projectId: number,
  issueId: number | null,
  viewerId: string,
  { traceId, attempt }: { traceId?: string; attempt?: number },
) {
  const picked = traceId != null || attempt != null;
  const rows = await db
    .select({ id: agentTrace.id })
    .from(agentTrace)
    .where(
      and(
        eq(agentTrace.agentId, agentId),
        eq(agentTrace.runId, runId),
        eq(agentTrace.projectId, projectId),
        issueId == null ? isNull(agentTrace.issueId) : eq(agentTrace.issueId, issueId),
        readableBy(viewerId),
      ),
    )
    .orderBy(asc(agentTrace.startedAt), asc(agentTrace.id));
  const ids = rows.map((row) => row.id);
  let index = ids.length - 1;
  if (traceId != null) index = ids.indexOf(traceId);
  else if (attempt != null) index = attempt - 1;
  const id = ids[index];
  const detail = id == null ? null : await getAgentTrace(agentId, id, viewerId);
  if (!detail) return picked ? undefined : null;
  return {
    ...detail,
    previousTraceId: ids[index - 1] ?? null,
    attempt: index + 1,
    attempts: ids.length,
  };
}
