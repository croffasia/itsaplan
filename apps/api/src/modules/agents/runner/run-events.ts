import { db, agentRun, agentRunTrace, issue } from '@repo/db';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { runVisibleTo } from '../core/run-visibility';
import { runCanceled } from './service';
import { writeAttemptSpans, type StoredEvent } from './external-trace';
import type { AgUiEventBody } from '../model';

const MAX_EVENTS = 2000;
const MAX_BYTES = 1_000_000;
// Model calls are kept past the two limits above, because Usage and the budgets count them,
// up to this many in all. An attempt lasts at most the run time limit and makes far fewer.
const MAX_MODEL_CALLS = 5000;

// Stores a batch of an attempt's events, then writes the spans they changed. A span write
// that fails is logged: closing the attempt writes every span again. The queue is told after
// the spans exist, so a browser that refetches reads them.
export async function appendRunEvents(
  agentId: number,
  runId: number,
  input: {
    attempt: number;
    offset: number;
    events: AgUiEventBody[];
    sessionId?: string;
    cliSessionId?: string;
  },
) {
  const { stored, projectId, ...ack } = await storeRunEvents(agentId, runId, input);
  if (stored) {
    try {
      await writeAttemptSpans(runId, input.attempt, { fromIndex: stored.from });
    } catch (error) {
      console.error(`[agent-runner] run ${runId} could not write its trace:`, error);
    }
  }
  if (projectId != null) {
    await db.execute(sql`SELECT bump_rev(${'runner-queue:' + projectId}, ${projectId})`);
  }
  return ack;
}

async function storeRunEvents(
  agentId: number,
  runId: number,
  input: Parameters<typeof appendRunEvents>[2],
): Promise<{
  nextOffset: number;
  truncated: boolean;
  canceled: boolean;
  stored?: { from: number };
  projectId?: number;
}> {
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select()
      .from(agentRun)
      .where(
        and(
          eq(agentRun.id, runId),
          eq(agentRun.agentId, agentId),
          eq(agentRun.status, 'pending'),
          eq(agentRun.attempts, input.attempt),
          sql`${agentRun.executionStartedAt} IS NOT NULL AND ${agentRun.nextAttemptAt} > now()`,
        ),
      )
      .for('update');
    if (!run) {
      // Nothing of a stopped run's batch is kept.
      if (await runCanceled(agentId, runId, input.attempt, tx)) {
        return { nextOffset: input.offset, truncated: false, canceled: true };
      }
      throw new HttpError(404, 'Active run attempt not found');
    }
    await tx.insert(agentRunTrace).values({ runId, attempt: input.attempt }).onConflictDoNothing();
    const key = and(eq(agentRunTrace.runId, runId), eq(agentRunTrace.attempt, input.attempt));
    const [trace] = await tx.select().from(agentRunTrace).where(key);
    if (trace.sessionId && input.sessionId && trace.sessionId !== input.sessionId) {
      throw new HttpError(409, 'Session is already bound to this attempt');
    }
    if (input.offset > trace.nextOffset) throw new HttpError(409, 'Unexpected trace offset');
    const unseen = input.events.slice(trace.nextOffset - input.offset);
    if (unseen.length === 0) {
      return { nextOffset: trace.nextOffset, truncated: trace.truncated, canceled: false };
    }
    const events = trace.events as StoredEvent[];
    const from = events.length;
    let bytes = Buffer.byteLength(JSON.stringify(events));
    let truncated = trace.truncated;
    let calls = events.filter((stored) => stored.event.type === 'CUSTOM').length;
    const receivedAt = new Date().toISOString();
    for (const event of unseen) {
      const stored = { event, receivedAt };
      const size = Buffer.byteLength(JSON.stringify(stored)) + 1;
      const call = event.type === 'CUSTOM';
      const fits = call
        ? calls < MAX_MODEL_CALLS
        : !truncated && events.length < MAX_EVENTS && bytes + size <= MAX_BYTES;
      if (!fits) {
        truncated = true;
        continue;
      }
      if (call) calls++;
      events.push(stored);
      bytes += size;
    }
    const nextOffset = input.offset + input.events.length;
    await tx
      .update(agentRunTrace)
      .set({
        events,
        nextOffset,
        truncated,
        sessionId: trace.sessionId ?? input.sessionId ?? null,
      })
      .where(key);
    // The trace keeps only a Codex id, which builds its link. The run keeps any session, so a
    // run that ends without a result still hands its session to the next run of the thread.
    const runSessionId = input.sessionId ?? input.cliSessionId;
    if (runSessionId && run.sessionId !== runSessionId) {
      await tx.update(agentRun).set({ sessionId: runSessionId }).where(eq(agentRun.id, runId));
    }
    return {
      nextOffset,
      truncated,
      canceled: false,
      stored: events.length > from || truncated !== trace.truncated ? { from } : undefined,
      projectId: run.projectId,
    };
  });
}

// The run the viewer asks for, unless its issue moved to another project or what it is about is
// hidden from them: its project, agent, issue and initiator.
export async function visibleRun(runId: number, viewerId: string) {
  const [row] = await db
    .select({
      projectId: agentRun.projectId,
      agentId: agentRun.agentId,
      issueId: agentRun.issueId,
      initiatorUserId: agentRun.requestedByUserId,
    })
    .from(agentRun)
    .leftJoin(issue, and(eq(issue.id, agentRun.issueId), isNull(issue.deletedAt)))
    .where(
      and(
        eq(agentRun.id, runId),
        or(isNull(agentRun.issueId), eq(issue.projectId, agentRun.projectId)),
        await runVisibleTo(viewerId),
      ),
    );
  return row;
}
