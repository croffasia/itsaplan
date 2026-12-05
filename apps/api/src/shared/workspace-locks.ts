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
//
// A build may lock workspaces of its own as well, as one whose workspaces are paid for one by
// one locks those not paid for (setWorkspaceLocks). They are locked in the same way, and
// whoever reaches one is told the build's reason.

export const WORKSPACE_LOCKED = 'WORKSPACE_LOCKED';
const WORKSPACE_LOCKED_MESSAGE =
  'This workspace is locked: its owner owns more workspaces than this instance allows';

export interface WorkspaceLocks {
  // The workspaces the build locks, asked on every check, so it answers from memory.
  locked: () => ReadonlySet<number>;
  // What a request into one of them and a run there are told.
  message: string;
}

let buildLocks: WorkspaceLocks | null = null;

// Each call replaces the build's locks; none, as on a self-hosted instance, takes them away.
export function setWorkspaceLocks(next?: WorkspaceLocks): void {
  buildLocks = next ?? null;
}

function lockedByBuild(): ReadonlySet<number> {
  return buildLocks ? buildLocks.locked() : new Set();
}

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
  const pastLimit = await lockedPastLimit();
  const byBuild = lockedByBuild();
  return byBuild.size === 0 ? pastLimit : new Set([...pastLimit, ...byBuild]);
}

// What a request into the workspace and a run there are told while it is locked, or null
// while it is open. The build's reason comes first.
export async function workspaceLockReason(workspaceId: number): Promise<string | null> {
  if (buildLocks && lockedByBuild().has(workspaceId)) return buildLocks.message;
  return (await lockedPastLimit()).has(workspaceId) ? WORKSPACE_LOCKED_MESSAGE : null;
}

async function lockedPastLimit(): Promise<Set<number>> {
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

// workspaceLockReason of the team's workspace. The team is looked up only while some
// workspace is locked.
export async function teamLockReason(teamId: number): Promise<string | null> {
  if ((await lockedWorkspaceIds()).size === 0) return null;
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  return row ? workspaceLockReason(row.workspaceId) : null;
}

export async function projectLockReason(projectId: number): Promise<string | null> {
  if ((await lockedWorkspaceIds()).size === 0) return null;
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  return row ? workspaceLockReason(row.workspaceId) : null;
}

export async function isTeamLocked(teamId: number): Promise<boolean> {
  return (await teamLockReason(teamId)) !== null;
}

export async function isProjectLocked(projectId: number): Promise<boolean> {
  return (await projectLockReason(projectId)) !== null;
}

// Whether the project a public file belongs to is in a locked workspace. The project is
// looked up only while some workspace is locked.
export async function inLockedWorkspace(projectOf: () => Promise<number | null>): Promise<boolean> {
  if ((await lockedWorkspaceIds()).size === 0) return false;
  const projectId = await projectOf();
  return projectId !== null && (await isProjectLocked(projectId));
}

export function workspaceLockedError(message: string): HttpError {
  return new HttpError(403, message, WORKSPACE_LOCKED);
}

function throwIfLocked(reason: string | null): void {
  if (reason !== null) throw workspaceLockedError(reason);
}

export async function assertWorkspaceOpen(workspaceId: number): Promise<void> {
  throwIfLocked(await workspaceLockReason(workspaceId));
}

export async function assertTeamOpen(teamId: number): Promise<void> {
  throwIfLocked(await teamLockReason(teamId));
}

export async function assertProjectOpen(projectId: number): Promise<void> {
  throwIfLocked(await projectLockReason(projectId));
}
