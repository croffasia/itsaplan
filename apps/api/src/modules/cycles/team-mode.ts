import { db, cycle, issue, project, projectColumn, team, type DbExecutor } from '@repo/db';
import { and, eq, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { transferCycleIssues } from '#modules/issues/service';
import {
  FINISHED,
  TODAY,
  createCycle,
  ownerTimezone,
  todayIn,
  type CycleRow,
  type NewCycleInput,
} from './service';
import { DUE, claimRollover } from './rollover';

// A team plans either in team cycles or in cycles of each project, never both at once:
// a switch closes the cycles of the kind it leaves. The finished ones stay as the record
// of what they delivered, the running ones finish now and the upcoming ones are deleted.
// A cycle that ended on its dates but has not rolled over yet counts as running, so the
// rollover never moves its issues into a cycle of the mode left.
// Switching on opens the first team cycle and moves into it the open issues of the
// running project cycles; switching off takes the open issues off the running team cycle.

export interface ModeChange {
  teamCycles: boolean;
  // What switching to the other mode does: the running cycles it finishes, the upcoming
  // ones it deletes, and the open issues of the running ones it moves.
  finishing: number;
  deleting: number;
  moving: number;
}

async function teamMode(teamId: number): Promise<boolean> {
  const [row] = await db
    .select({ teamCycles: team.teamCycles })
    .from(team)
    .where(eq(team.id, teamId));
  if (!row) throw new HttpError(404, 'Team not found');
  return row.teamCycles;
}

// The cycles a switch to `on` closes: the team's own when it goes back to project cycles,
// else those of its projects.
function leaving(teamId: number, on: boolean): SQL {
  return on
    ? inArray(
        cycle.projectId,
        db.select({ id: project.id }).from(project).where(eq(project.teamId, teamId)),
      )
    : eq(cycle.teamId, teamId);
}

async function closing(teamId: number, on: boolean, exec: DbExecutor = db) {
  const rows = await exec
    .select({
      id: cycle.id,
      projectId: cycle.projectId,
      running: sql<boolean>`${cycle.startDate} <= ${TODAY}`,
    })
    .from(cycle)
    .where(and(leaving(teamId, on), or(sql`not ${FINISHED}`, DUE)));
  return {
    running: rows.filter((r) => r.running),
    upcoming: rows.filter((r) => !r.running).map((r) => r.id),
  };
}

// How many open issues of these cycles setTeamCycles moves: those of the team's projects
// with cycles on.
async function countOpenIssues(teamId: number, cycleIds: number[]): Promise<number> {
  if (cycleIds.length === 0) return 0;
  return db.$count(
    db
      .select({ id: issue.id })
      .from(issue)
      .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .innerJoin(project, eq(project.id, issue.projectId))
      .where(
        and(
          inArray(issue.cycleId, cycleIds),
          eq(project.teamId, teamId),
          eq(project.cyclesEnabled, true),
          isNull(issue.archivedAt),
          isNull(issue.deletedAt),
          notInArray(projectColumn.stateType, ['completed', 'canceled']),
        ),
      )
      .as('open'),
  );
}

export async function previewModeChange(teamId: number): Promise<ModeChange> {
  const current = await teamMode(teamId);
  const { running, upcoming } = await closing(teamId, !current);
  return {
    teamCycles: current,
    finishing: running.length,
    deleting: upcoming.length,
    moving: await countOpenIssues(
      teamId,
      running.map((r) => r.id),
    ),
  };
}

export interface ModeSwitched {
  teamCycles: boolean;
  // The first team cycle, when the switch turned team cycles on.
  cycle: CycleRow | null;
  moved: number;
}

export async function setTeamCycles(
  teamId: number,
  on: boolean,
  firstCycle: NewCycleInput | undefined,
  actorUserId: string,
): Promise<ModeSwitched> {
  if (on && !firstCycle) throw new HttpError(400, 'Set up the first team cycle to switch');
  if (on && firstCycle!.endDate < todayIn(await ownerTimezone({ teamId })))
    throw new HttpError(400, 'The first team cycle must not have ended');
  const switched = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ teamCycles: team.teamCycles })
      .from(team)
      .where(eq(team.id, teamId))
      .for('update');
    if (!locked) throw new HttpError(404, 'Team not found');
    if (locked.teamCycles === on) return null;
    for (const { id } of (await closing(teamId, on, tx)).running) {
      if (!(await claimRollover(tx, id)))
        throw new HttpError(409, 'A cycle is moving its open issues on. Try again in a minute');
    }
    // Read again: a rollover that ended meanwhile has created the next cycle.
    const { running, upcoming } = await closing(teamId, on, tx);
    if (running.length > 0) {
      await tx
        .update(cycle)
        .set({ completedAt: sql`now()`, updatedAt: sql`now()` })
        .where(
          inArray(
            cycle.id,
            running.map((r) => r.id),
          ),
        );
    }
    if (upcoming.length > 0) await tx.delete(cycle).where(inArray(cycle.id, upcoming));
    await tx.update(team).set({ teamCycles: on }).where(eq(team.id, teamId));
    const opened = on ? await createCycle({ teamId }, firstCycle!, tx) : null;
    return { running, opened };
  });
  if (!switched) return { teamCycles: on, cycle: null, moved: 0 };

  // Moved after the commit, one issue at a time as a hand-made move, so each lands in its
  // feed. A project with cycles off takes no cycle: its issues stay on the finished one.
  const { running, opened } = switched;
  const projects = await db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.teamId, teamId), eq(project.cyclesEnabled, true)));
  const open = new Set(projects.map((p) => p.id));
  let moved = 0;
  for (const finished of running) {
    const from = finished.projectId == null ? [...open] : [finished.projectId];
    const projectIds = from.filter((id) => open.has(id));
    if (projectIds.length === 0) continue;
    moved += await transferCycleIssues(projectIds, finished.id, opened?.id ?? null, actorUserId);
  }
  return { teamCycles: on, cycle: opened, moved };
}

export async function createTeamCycle(teamId: number, input: NewCycleInput): Promise<CycleRow> {
  if (!(await teamMode(teamId)))
    throw new HttpError(409, 'The team plans in cycles of each project');
  return createCycle({ teamId }, input);
}
