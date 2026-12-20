import { db, project, team, workspaceManager } from '@repo/db';
import { and, eq, exists, inArray, notInArray, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { projectAccesses, teamAccesses } from '#shared/access';
import { HttpError } from '#shared/lib';
import { assertWorkspaceOpen, lockedWorkspaceIds } from '#shared/workspace-locks';
import { getWorkspaceRole } from '#modules/workspaces/service';

// A board and a dashboard under Home both cover several projects of one workspace: the
// projects of their teams, those created later too, and the ones picked one by one. Both are
// shared with the workspace or private to one person. The rules for that are here.

type HolderName = 'board' | 'dashboard';
type IdColumn = AnyPgColumn<{ data: number; notNull: true }>;

// The columns of the holder's table and of the two that list its teams and projects.
export interface SourceHolder {
  id: IdColumn;
  workspaceId: IdColumn;
  isPrivate: AnyPgColumn;
  ownerUserId: AnyPgColumn;
  teams: { table: PgTable; holderId: IdColumn; teamId: IdColumn };
  projects: { table: PgTable; holderId: IdColumn; projectId: IdColumn };
}

export interface Sources {
  teamIds: number[];
  projectIds: number[];
}

// A shared one is seen by whoever reads one of its projects (`readable`) and by the owner and
// admins of its workspace, who manage it even when it holds no project yet. A private one is
// seen by its owner alone.
export async function visibleTo(
  holder: SourceHolder,
  userId: string,
  readable: number[],
): Promise<SQL | undefined> {
  const { teams, projects } = holder;
  const locked = await lockedWorkspaceIds();
  const holds = (sources: SQL) =>
    and(inArray(project.id, readable), eq(team.workspaceId, holder.workspaceId), sources);
  const readsProject =
    readable.length > 0
      ? or(
          exists(
            db
              .select({ one: sql`1` })
              .from(projects.table)
              .innerJoin(project, eq(project.id, projects.projectId))
              .innerJoin(team, eq(team.id, project.teamId))
              .where(holds(eq(projects.holderId, holder.id))),
          ),
          exists(
            db
              .select({ one: sql`1` })
              .from(teams.table)
              .innerJoin(project, eq(project.teamId, teams.teamId))
              .innerJoin(team, eq(team.id, project.teamId))
              .where(holds(eq(teams.holderId, holder.id))),
          ),
        )
      : undefined;
  const managesWorkspace = exists(
    db
      .select({ one: sql`1` })
      .from(workspaceManager)
      .where(
        and(
          eq(workspaceManager.workspaceId, holder.workspaceId),
          eq(workspaceManager.userId, userId),
        ),
      ),
  );
  return and(
    or(
      eq(holder.ownerUserId, userId),
      and(eq(holder.isPrivate, false), or(managesWorkspace, readsProject)),
    ),
    locked.size > 0 ? notInArray(holder.workspaceId, [...locked]) : undefined,
  );
}

// The teams and projects of each row, by its id. A reader of a shared one learns only those
// they read themselves.
export async function shownSources(
  { teams, projects }: SourceHolder,
  rows: { id: number; workspaceId: number; isPrivate: boolean }[],
  userId: string,
  readable: number[],
): Promise<Map<number, Sources>> {
  if (rows.length === 0) return new Map();
  const ids = rows.map((row) => row.id);
  const sharedIn = [...new Set(rows.filter((r) => !r.isPrivate).map((r) => r.workspaceId))];
  const [heldTeams, heldProjects, roles, readableTeams] = await Promise.all([
    db
      .select({ holderId: teams.holderId, teamId: teams.teamId })
      .from(teams.table)
      .where(inArray(teams.holderId, ids)),
    db
      .select({ holderId: projects.holderId, projectId: projects.projectId })
      .from(projects.table)
      .where(inArray(projects.holderId, ids)),
    Promise.all(sharedIn.map((workspaceId) => getWorkspaceRole(workspaceId, userId))),
    sharedIn.length > 0 && readable.length > 0
      ? db
          .selectDistinct({ teamId: project.teamId })
          .from(project)
          .where(inArray(project.id, readable))
      : [],
  ]);
  const manages = new Set(sharedIn.filter((_, i) => roles[i]));
  const readableProjects = new Set(readable);
  const readableTeamIds = new Set(readableTeams.map((row) => row.teamId));
  return new Map(
    rows.map((row) => {
      const reader = !row.isPrivate && !manages.has(row.workspaceId);
      return [
        row.id,
        {
          teamIds: heldTeams
            .filter((t) => t.holderId === row.id && (!reader || readableTeamIds.has(t.teamId)))
            .map((t) => t.teamId),
          projectIds: heldProjects
            .filter((p) => p.holderId === row.id && (!reader || readableProjects.has(p.projectId)))
            .map((p) => p.projectId),
        },
      ];
    }),
  );
}

// The workspace of the teams and projects to hold. The caller must reach each of them, and
// they must all sit in one workspace.
export async function sourcesWorkspace(
  name: HolderName,
  userId: string,
  { teamIds, projectIds }: Sources,
): Promise<number> {
  if (teamIds.length === 0 && projectIds.length === 0) {
    throw new HttpError(400, `A ${name} holds at least one team or project`);
  }
  const [teams, projects, teamAccess, projectAccess] = await Promise.all([
    teamIds.length > 0
      ? db.select({ workspaceId: team.workspaceId }).from(team).where(inArray(team.id, teamIds))
      : [],
    projectIds.length > 0
      ? db
          .select({ workspaceId: team.workspaceId })
          .from(project)
          .innerJoin(team, eq(team.id, project.teamId))
          .where(inArray(project.id, projectIds))
      : [],
    teamAccesses(teamIds, userId),
    projectAccesses(userId, { projectIds, includeArchived: true }),
  ]);
  if (teamIds.some((id) => !teamAccess.has(id))) {
    throw new HttpError(404, 'Team not found');
  }
  if (projectIds.some((id) => !projectAccess.has(id))) {
    throw new HttpError(404, 'Project not found');
  }
  const workspaces = new Set([...teams, ...projects].map((row) => row.workspaceId));
  if (workspaces.size > 1) {
    throw new HttpError(400, `A ${name} holds the projects of one workspace`);
  }
  return [...workspaces][0];
}

// Only what an update adds is checked: the editor may have lost access to a source already
// held, and still saves the rest.
export async function assertSourcesChange(
  name: HolderName,
  userId: string,
  held: Sources & { workspaceId: number },
  patch: Partial<Sources>,
): Promise<void> {
  if (!patch.teamIds && !patch.projectIds) return;
  const teamIds = patch.teamIds ?? held.teamIds;
  const projectIds = patch.projectIds ?? held.projectIds;
  if (teamIds.length === 0 && projectIds.length === 0) {
    throw new HttpError(400, `A ${name} holds at least one team or project`);
  }
  const added = {
    teamIds: teamIds.filter((id) => !held.teamIds.includes(id)),
    projectIds: projectIds.filter((id) => !held.projectIds.includes(id)),
  };
  if (added.teamIds.length === 0 && added.projectIds.length === 0) return;
  if ((await sourcesWorkspace(name, userId, added)) !== held.workspaceId) {
    throw new HttpError(400, `A ${name} holds the projects of one workspace`);
  }
}

// A shared one belongs to its workspace: its owner and admins make and change it.
export async function assertManagesShared(
  name: HolderName,
  workspaceId: number,
  userId: string,
): Promise<void> {
  if (!(await getWorkspaceRole(workspaceId, userId))) {
    throw new HttpError(403, `Only an owner or admin of the workspace changes its shared ${name}s`);
  }
  await assertWorkspaceOpen(workspaceId);
}
