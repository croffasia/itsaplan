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
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { pgErrorCode } from '#shared/lib';
import { lockedProjectIds, lockedWorkspaceIds } from '#shared/workspace-locks';
import { updateIssue } from '#modules/issues/service';
import { cyclesBlocked } from './access';
import { FINISHED, TODAY, createCycle, ownedBy, ownerOf } from './service';
import { lockCycleOwner, readCycleSettings, type CycleSettings } from './settings';

// Only cycles that ended on their dates roll over. Finishing early leaves the transfer
// to the person who finished the cycle, and cycles imported after their end keep their issues.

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
> & { settings: CycleSettings };

// The issues that move: not completed, canceled or archived, in a project that still
// plans into the owner's cycles, is not archived and keeps cycles on.
function openIssues(ended: Ended): Promise<{ id: number }[]> {
  const { rollover, columnIds, states } = ended.settings;
  const selected =
    ended.teamId != null
      ? inArray(projectColumn.stateType, states)
      : inArray(issue.columnId, columnIds);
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
        rollover === 'selected' ? selected : undefined,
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
  return db.transaction(async (tx) => {
    // Two parallel cycles can end together. Serialize their choice of a successor.
    // A mode switch locks the owner first and may already be waiting on the ended cycle.
    await lockCycleOwner(owner, tx, true);
    const planned = and(ownedBy(owner), sql`not ${FINISHED}`);
    // A cycle may still be active after parallel planning has been switched off.
    const preferred = ended.settings.defaultCycleId;
    const [active] = await tx
      .select({ id: cycle.id })
      .from(cycle)
      .where(and(planned, sql`${cycle.startDate} <= ${TODAY}`))
      .orderBy(desc(eq(cycle.id, preferred ?? 0)), desc(cycle.startDate), desc(cycle.id))
      .limit(1);
    if (active) return active.id;
    const [next] = await tx
      .select({ id: cycle.id })
      .from(cycle)
      .where(and(planned, sql`${cycle.startDate} > ${TODAY}`))
      .orderBy(asc(cycle.startDate), asc(cycle.id))
      .limit(1);
    if (next) return next.id;
    const today = new Date().toISOString().slice(0, 10);
    const length = Math.round((Date.parse(ended.endDate) - Date.parse(ended.startDate)) / DAY_MS);
    const created = await createCycle(
      owner,
      {
        name: nextCycleName(ended.name),
        startDate: today,
        endDate: addDays(today, length),
      },
      tx,
    );
    return created.id;
  });
}

async function rollOver(ended: Ended): Promise<void> {
  const { rollover, columnIds, states } = ended.settings;
  if (rollover === 'none') return;
  const open = await openIssues(ended);
  if (open.length === 0) return;
  if (rollover === 'selected') {
    const patch = { cycleId: await nextCycle(ended) };
    const onlyIfSelected = { cycleId: ended.id, columnIds, states };
    for (const row of open) await updateIssue(row.id, patch, actor, { onlyIfSelected });
    return;
  }
  const targetId = await nextCycle(ended);
  for (const row of open) await updateIssue(row.id, { cycleId: targetId }, actor);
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
        const settings = await readCycleSettings(ownerOf(ended), tx);
        await rollOver({ ...ended, settings });
        await tx.update(cycle).set({ rolledOverAt: new Date() }).where(eq(cycle.id, ended.id));
        return { id: ended.id, rolled: true };
      });
      if (!outcome) return rolled;
      if (outcome.rolled) rolled++;
      else skipped.push(outcome.id);
    } catch (error) {
      if (current == null) throw error;
      skipped.push(current);
      if (pgErrorCode(error) !== '55P03')
        console.error(`[background] cycle ${current} could not roll over:`, error);
    }
  }
}
