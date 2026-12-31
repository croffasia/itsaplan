import {
  db,
  cycle,
  issue,
  project,
  projectColumn,
  projectWorkspaceId,
  team,
  teamWorkspaceId,
  type DbExecutor,
} from '@repo/db';
import { and, asc, eq, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { lockedProjectIds, lockedWorkspaceIds } from '#shared/workspace-locks';
import { updateIssue } from '#modules/issues/service';
import { cyclesBlocked } from './access';
import {
  ENDS_AT,
  FINISHED,
  MADE_AFTER_END,
  createCycle,
  ownedBy,
  ownerOf,
  ownerTimezone,
  todayIn,
} from './service';

// When a cycle ends on its dates, its unfinished issues move on to its owner's next cycle
// that has not finished, the earliest. With none, a cycle of the same length is created
// from today to take them, or from the day after its end while the team's time zone, changed
// since, is not there yet. A cycle finished early is left alone: whoever finished it chose
// where its issues go. A cycle created after its end, as an import creates past ones, is a
// record and is not rolled over either.

const actor = { system: 'Auto-rollover' };

// By the moment and not the date: where the clocks go back at midnight, the next day begins
// an hour before the cycle's report is read.
export const DUE = and(
  isNull(cycle.rolledOverAt),
  isNull(cycle.completedAt),
  sql`now() >= ${ENDS_AT}`,
  sql`not ${MADE_AFTER_END}`,
);

// A locked workspace changes nothing by itself: its cycles roll over once it opens again.
async function outsideLocked(): Promise<SQL | undefined> {
  const locked = await lockedWorkspaceIds();
  if (locked.size === 0) return undefined;
  const lockedTeams = db
    .select({ id: team.id })
    .from(team)
    .where(inArray(team.workspaceId, [...locked]));
  return and(
    or(isNull(cycle.projectId), notInArray(cycle.projectId, lockedProjectIds(locked))),
    or(isNull(cycle.teamId), notInArray(cycle.teamId, lockedTeams)),
  );
}

type Ended = Pick<
  typeof cycle.$inferSelect,
  'id' | 'projectId' | 'teamId' | 'name' | 'startDate' | 'endDate'
>;

// The issues that move: not completed, canceled or archived, in a project that still
// plans into the owner's cycles, is not archived and keeps cycles on.
function openIssues(ended: Ended): Promise<{ id: number }[]> {
  const plansInto =
    ended.teamId != null ? eq(project.teamId, ended.teamId) : eq(project.id, ended.projectId!);
  return db
    .select({ id: issue.id })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(
      and(
        eq(issue.cycleId, ended.id),
        isNull(issue.archivedAt),
        isNull(issue.deletedAt),
        notInArray(projectColumn.stateType, ['completed', 'canceled']),
        plansInto,
        isNull(project.archivedAt),
        eq(project.cyclesEnabled, true),
      ),
    )
    .orderBy(asc(issue.id));
}

// "Sprint 12" is followed by "Sprint 13", as the web numbers a new cycle; a name with no
// number gets one. A scan rather than /^(.*?)(\d+)\s*$/: that regex backtracks in time
// quadratic in the name's length, and a long name would block the api on every rollover.
export function nextCycleName(name: string): string {
  const trimmed = name.trimEnd();
  let digitsFrom = trimmed.length;
  while (digitsFrom > 0 && isDigit(trimmed[digitsFrom - 1]!)) digitsFrom--;
  if (digitsFrom === trimmed.length) return `${name} 2`;
  return `${trimmed.slice(0, digitsFrom)}${Number(trimmed.slice(digitsFrom)) + 1}`;
}

const isDigit = (char: string) => char >= '0' && char <= '9';

const DAY_MS = 86_400_000;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

async function nextCycle(ended: Ended): Promise<number> {
  const owner = ownerOf(ended);
  const [next] = await db
    .select({ id: cycle.id })
    .from(cycle)
    .where(and(ownedBy(owner), sql`not ${FINISHED}`, sql`${cycle.startDate} > ${ended.endDate}`))
    .orderBy(asc(cycle.startDate), asc(cycle.id))
    .limit(1);
  if (next) return next.id;
  const today = todayIn(await ownerTimezone(owner));
  const dayAfter = addDays(ended.endDate, 1);
  const startDate = today > dayAfter ? today : dayAfter;
  const length = Math.round((Date.parse(ended.endDate) - Date.parse(ended.startDate)) / DAY_MS);
  const created = await createCycle(owner, {
    name: nextCycleName(ended.name),
    startDate,
    endDate: addDays(startDate, length),
  });
  return created.id;
}

async function rollOver(ended: Ended): Promise<void> {
  const open = await openIssues(ended);
  if (open.length === 0) return;
  const targetId = await nextCycle(ended);
  for (const row of open) {
    await updateIssue(row.id, { cycleId: targetId }, actor, { onlyIfOpenInCycle: ended.id });
  }
}

const ROLLOVER_LOCK_NAMESPACE = 8244;

// Whether `tx` alone may roll the cycle over or close it, until `tx` ends. An advisory lock and
// not a row lock: the rollover works on other connections of the pool, and requests waiting for
// the row could take them all.
export async function claimRollover(tx: DbExecutor, cycleId: number): Promise<boolean> {
  const [row] = await tx.execute<{ claimed: boolean }>(
    sql`select pg_try_advisory_xact_lock(${ROLLOVER_LOCK_NAMESPACE}, ${cycleId}) as claimed`,
  );
  return row!.claimed;
}

// Rolls over every cycle that is due, one at a time. One that another replica or a change of
// the team's mode has claimed is left to it. A cycle that fails is retried on the next run: the
// issues it moved are no longer open, and the next cycle it created is the one found. A cycle
// of a workspace whose limits block cycles waits, as one of a locked workspace does.
export async function rollOverCycles(): Promise<number> {
  const unlocked = await outsideLocked();
  const skipped: number[] = [];
  let rolled = 0;
  for (;;) {
    let current: number | null = null;
    try {
      const outcome = await db.transaction(async (tx) => {
        const [due] = await tx
          .select({ id: cycle.id })
          .from(cycle)
          .where(and(DUE, unlocked, notInArray(cycle.id, skipped)))
          .orderBy(asc(cycle.endDate), asc(cycle.id))
          .limit(1);
        if (!due) return null;
        current = due.id;
        if (!(await claimRollover(tx, due.id))) return { id: due.id, rolled: false };
        // Read once claimed: whoever held it may have just rolled it over.
        const [ended] = await tx
          .select({
            id: cycle.id,
            projectId: cycle.projectId,
            teamId: cycle.teamId,
            name: cycle.name,
            startDate: cycle.startDate,
            endDate: cycle.endDate,
          })
          .from(cycle)
          .where(and(eq(cycle.id, due.id), DUE));
        if (!ended) return { id: due.id, rolled: false };
        const workspaceId =
          ended.teamId != null
            ? await teamWorkspaceId(ended.teamId, tx)
            : await projectWorkspaceId(ended.projectId!, tx);
        if (await cyclesBlocked(workspaceId)) return { id: ended.id, rolled: false };
        await rollOver(ended);
        await tx.update(cycle).set({ rolledOverAt: new Date() }).where(eq(cycle.id, ended.id));
        return { id: ended.id, rolled: true };
      });
      if (!outcome) return rolled;
      if (outcome.rolled) rolled++;
      else skipped.push(outcome.id);
    } catch (error) {
      if (current == null) throw error;
      skipped.push(current);
      console.error(`[background] cycle ${current} could not roll over:`, error);
    }
  }
}
