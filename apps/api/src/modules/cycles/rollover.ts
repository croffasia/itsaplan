import {
  db,
  cycle,
  issue,
  project,
  projectColumn,
  projectWorkspaceId,
  team,
  teamWorkspaceId,
} from '@repo/db';
import { and, asc, eq, inArray, isNull, lt, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { lockedProjectIds, lockedWorkspaceIds } from '#shared/workspace-locks';
import { updateIssue } from '#modules/issues/service';
import { cyclesBlocked } from './access';
import { FINISHED, TODAY, createCycle, ownedBy, ownerOf } from './service';

// When a cycle ends on its dates, its unfinished issues move on to its owner's next cycle
// that has not finished, the earliest. With none, a cycle of the same length is created
// from today to take them. A cycle finished early is left alone: whoever finished it chose
// where its issues go. A cycle created after its end, as an import creates past ones, is a
// record and is not rolled over either.

const actor = { system: 'Auto-rollover' };

export const DUE = and(
  isNull(cycle.rolledOverAt),
  isNull(cycle.completedAt),
  lt(cycle.endDate, TODAY),
  sql`${cycle.createdAt} < (${cycle.endDate} + 1)::timestamp at time zone 'utc'`,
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
  const today = new Date().toISOString().slice(0, 10);
  const length = Math.round((Date.parse(ended.endDate) - Date.parse(ended.startDate)) / DAY_MS);
  const created = await createCycle(owner, {
    name: nextCycleName(ended.name),
    startDate: today,
    endDate: addDays(today, length),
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

// Rolls over every cycle that is due, one at a time. A cycle is held with FOR NO KEY
// UPDATE SKIP LOCKED until it is done, so another replica skips it, and an issue moved
// into the next cycle still passes its foreign key check on the cycle row. A cycle that
// fails is retried on the next run: the issues it moved are no longer open, and the next
// cycle it created is the one found. A cycle of a workspace whose limits block cycles waits,
// as one of a locked workspace does.
export async function rollOverCycles(): Promise<number> {
  const unlocked = await outsideLocked();
  const skipped: number[] = [];
  let rolled = 0;
  for (;;) {
    let current: number | null = null;
    try {
      const outcome = await db.transaction(async (tx) => {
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
          .where(and(DUE, unlocked, notInArray(cycle.id, skipped)))
          .orderBy(asc(cycle.endDate), asc(cycle.id))
          .limit(1)
          .for('no key update', { skipLocked: true });
        if (!ended) return null;
        current = ended.id;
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
