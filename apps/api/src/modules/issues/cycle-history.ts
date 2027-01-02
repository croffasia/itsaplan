import { db, cycle, issueCycle } from '@repo/db';
import { and, asc, eq, inArray, isNull, max, or, sql, type SQL } from 'drizzle-orm';
import { iso } from '#shared/lib';
import { ENDS_AT, MADE_AFTER_END, cycleStatus, type CycleStatus } from '#modules/cycles/service';

// The cycles an issue was planned into, kept in issue_cycle. issue.cycle_id holds
// only the current one, and the change log records cycle names rather than ids, so
// neither answers how often an issue was carried over. The table keeps every
// stretch, planning that was taken back included — the scope-change metrics count
// those raw stretches.

export interface IssueCycleRow {
  cycleId: number;
  name: string;
  startDate: string;
  endDate: string;
  status: CycleStatus;
  enteredAt: string;
  leftAt: string | null;
}

const onCycle = (issueId: number, cycleId: number) =>
  and(eq(issueCycle.issueId, issueId), eq(issueCycle.cycleId, cycleId));

// Whether the cycle was created after its end, so it takes issues although it has finished.
const ofPastCycle = (cycleId: number, when?: SQL) =>
  inArray(
    issueCycle.cycleId,
    db
      .select({ id: cycle.id })
      .from(cycle)
      .where(and(eq(cycle.id, cycleId), MADE_AFTER_END, when)),
  );

// Call this from every write that changes issue.cycle_id. A cycle delete needs no
// call — its records go with it.
export async function recordCycleChange(
  issueId: number,
  before: number | null,
  after: number | null,
): Promise<void> {
  if (before === after) return;
  if (before !== null) {
    const held = and(onCycle(issueId, before), isNull(issueCycle.leftAt));
    // Taking an issue off a past cycle undoes adding it there. One that moves on to another
    // cycle, or was in it while it ran, stays in its report.
    if (after === null) {
      await db
        .delete(issueCycle)
        .where(and(held, ofPastCycle(before, sql`${issueCycle.enteredAt} >= ${ENDS_AT}`)));
    }
    await db
      .update(issueCycle)
      .set({ leftAt: sql`now()` })
      .where(held);
  }
  if (after === null) return;
  // A second stretch over the end of a past cycle would count the issue twice.
  const last = db
    .select({ id: max(issueCycle.id) })
    .from(issueCycle)
    .where(onCycle(issueId, after));
  const back = await db
    .update(issueCycle)
    .set({ leftAt: null })
    .where(and(eq(issueCycle.id, last), ofPastCycle(after)))
    .returning({ id: issueCycle.id });
  if (back.length > 0) return;
  // An open record for this pair already exists when the issue moved back onto a
  // cycle it never left in the table.
  await db.insert(issueCycle).values({ issueId, cycleId: after }).onConflictDoNothing();
}

// The cycles an issue was in, oldest first: the stretches it was still holding when
// the cycle ended, plus the one it holds now. A stretch the issue was planned out of
// before the cycle ended says nothing about where the work happened, so it is
// dropped here. A cycle appears once: an issue that was planned into the same cycle
// twice has its stretches folded into the first entry and the last exit.
export async function listIssueCycles(issueId: number): Promise<IssueCycleRow[]> {
  const rows = await db
    .select({
      cycleId: cycle.id,
      name: cycle.name,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      completedAt: cycle.completedAt,
      timezone: cycle.timezone,
      enteredAt: issueCycle.enteredAt,
      leftAt: issueCycle.leftAt,
    })
    .from(issueCycle)
    .innerJoin(cycle, eq(cycle.id, issueCycle.cycleId))
    .where(
      and(
        eq(issueCycle.issueId, issueId),
        // A cycle covers its end date in its own time zone, so it ends the day after —
        // unless it was finished early, which ended it at that moment.
        or(
          isNull(issueCycle.leftAt),
          sql`${issueCycle.leftAt} >= coalesce(${cycle.completedAt}, (${cycle.endDate} + interval '1 day') at time zone ${cycle.timezone})`,
        ),
      ),
    )
    .orderBy(asc(issueCycle.enteredAt), asc(issueCycle.id));
  // Two stretches of one cycle both survive the filter once the cycle's end date is
  // moved back past the moment the issue left it.
  const byCycle = new Map<number, IssueCycleRow>();
  for (const r of rows) {
    const seen = byCycle.get(r.cycleId);
    if (seen) {
      seen.leftAt = r.leftAt ? iso(r.leftAt) : null;
      continue;
    }
    byCycle.set(r.cycleId, {
      cycleId: r.cycleId,
      name: r.name,
      startDate: r.startDate,
      endDate: r.endDate,
      status: cycleStatus(r),
      enteredAt: iso(r.enteredAt),
      leftAt: r.leftAt ? iso(r.leftAt) : null,
    });
  }
  return [...byCycle.values()];
}
