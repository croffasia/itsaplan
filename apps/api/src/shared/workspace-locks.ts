import { db, project, team, workspace, workspaceManager } from '@repo/db';
import { and, eq, gt, inArray, notInArray, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { HttpError } from './lib';
import { getOwnedWorkspaceLimit } from './limits';

// A person owns as many workspaces as getOwnedWorkspaceLimit gives. The workspaces they own
// past it, as when a build that raised the limit lowers it again, are locked: the oldest
// stay open, and the rest answer 403 WORKSPACE_LOCKED to whoever has access to them and run
// no agent until the limit is raised. Nothing in them is deleted. A workspace the instance
// owner holds because its owner's account was deleted (`workspace.inherited`) counts against
// no limit.

export const WORKSPACE_LOCKED = 'WORKSPACE_LOCKED';
export const WORKSPACE_LOCKED_MESSAGE =
  'This workspace is locked: its owner owns more workspaces than this instance allows';

// ponytail: each replica keeps the set for TTL_MS, so a change of owner reaches the other
// replicas that much later; a change of the limit reaches this one at once.
const TTL_MS = 10_000;
let cached: { limit: number; at: number; ids: Set<number> } | null = null;
// Bumped by forgetWorkspaceLocks, so a read that began before a change does not cache what
// it found.
let generation = 0;

export function forgetWorkspaceLocks(): void {
  cached = null;
  generation += 1;
}

export async function lockedWorkspaceIds(): Promise<Set<number>> {
  const limit = getOwnedWorkspaceLimit();
  if (limit === 0) return new Set();
  if (cached && cached.limit === limit && Date.now() - cached.at < TTL_MS) return cached.ids;
  const started = generation;
  const ranked = db
    .select({
      id: workspace.id,
      rank: sql<number>`row_number() over (partition by ${workspaceManager.userId} order by ${workspace.createdAt}, ${workspace.id})`.as(
        'rank',
      ),
    })
    .from(workspace)
    .innerJoin(
      workspaceManager,
      and(eq(workspaceManager.workspaceId, workspace.id), eq(workspaceManager.role, 'owner')),
    )
    .where(eq(workspace.inherited, false))
    .as('ranked');
  const rows = await db.select({ id: ranked.id }).from(ranked).where(gt(ranked.rank, limit));
  const ids = new Set(rows.map((row) => row.id));
  if (started === generation) cached = { limit, at: Date.now(), ids };
  return ids;
}

// The projects of the locked workspaces, as a subquery.
export function lockedProjectIds(locked: Set<number>) {
  return db
    .select({ id: project.id })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(inArray(team.workspaceId, [...locked]));
}

// For `and(...)` on rows that name a project: keeps those outside locked workspaces, and adds
// nothing while none is locked.
export async function outsideLockedWorkspaces(projectId: SQLWrapper): Promise<SQL | undefined> {
  const locked = await lockedWorkspaceIds();
  return locked.size > 0 ? notInArray(projectId, lockedProjectIds(locked)) : undefined;
}

export async function isTeamLocked(teamId: number): Promise<boolean> {
  const locked = await lockedWorkspaceIds();
  if (locked.size === 0) return false;
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  return !!row && locked.has(row.workspaceId);
}

export async function isProjectLocked(projectId: number): Promise<boolean> {
  const locked = await lockedWorkspaceIds();
  if (locked.size === 0) return false;
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  return !!row && locked.has(row.workspaceId);
}

// Whether the project a public file belongs to is in a locked workspace. The project is
// looked up only while some workspace is locked.
export async function inLockedWorkspace(projectOf: () => Promise<number | null>): Promise<boolean> {
  if ((await lockedWorkspaceIds()).size === 0) return false;
  const projectId = await projectOf();
  return projectId !== null && (await isProjectLocked(projectId));
}

export function workspaceLockedError(): HttpError {
  return new HttpError(403, WORKSPACE_LOCKED_MESSAGE, WORKSPACE_LOCKED);
}

export async function assertWorkspaceOpen(workspaceId: number): Promise<void> {
  if ((await lockedWorkspaceIds()).has(workspaceId)) throw workspaceLockedError();
}

export async function assertTeamOpen(teamId: number): Promise<void> {
  if (await isTeamLocked(teamId)) throw workspaceLockedError();
}

export async function assertProjectOpen(projectId: number): Promise<void> {
  if (await isProjectLocked(projectId)) throw workspaceLockedError();
}
