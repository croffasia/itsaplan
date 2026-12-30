import {
  agentApproval,
  agentRun,
  db,
  project,
  projectMember,
  team,
  teamMember,
  user,
} from '@repo/db';
import { and, eq, exists, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { getMcpApp } from '#mcp/app-ref';
import { routeTools } from '#mcp/generate';
import { getProjectAccess, getTeamAccess, projectAccesses } from '#shared/access';
import { hasPermission, needsWorkItems } from '#shared/permissions';
import { internalCommentProjects } from '#modules/issues/internal-comments';
import { runsTeam, type TeamStanding } from '#modules/teams/service';
import { projectGrants } from '#modules/workspaces/service';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import type { ProjectAccess } from '#shared/workspace-roles';
import { runVisibleTo } from '../core/run-visibility';
import { isAgentUser } from '../core/service';

// Who reads a request and who decides on it. It is read by the person it waits for, the person
// the agent worked for, both while they still reach its project, and whoever runs the team or
// owns the project; all of them but the second decide. A request on work items is closed to a
// person who does not read them. An agent never decides.

function workItemActions(): string[] {
  return routeTools(getMcpApp())
    .filter(({ permission }) => {
      const resource = permission?.[0];
      return resource && (resource === 'work_items' || needsWorkItems(resource));
    })
    .map(({ name }) => name);
}

export const isOnWorkItems = (request: { action: string; issueId: number | null }) =>
  request.issueId !== null || workItemActions().includes(request.action);

const readsWorkItems = (access: ProjectAccess) =>
  hasPermission(access.permissions, 'work_items', 'read');

// A deactivated person keeps their projects and cannot sign in to decide.
export const activeUser = sql`${user.active} is not false`;

const isActive = async (userId: string) =>
  (await db.$count(user, and(eq(user.id, userId), activeUser))) > 0;

export async function mayBeAssigned(
  userId: string,
  teamId: number,
  projectId: number | null,
  onWorkItems = false,
): Promise<boolean> {
  if (!(await isActive(userId)) || (await isAgentUser(userId))) return false;
  if (projectId == null) {
    const access = await getTeamAccess(teamId, userId);
    if (!access) return false;
    if (!onWorkItems || runsTeam(access.role)) return true;
    return (await deciderReach(userId)).workItemTeamIds.has(teamId);
  }
  const access = await getProjectAccess(projectId, userId);
  return access !== null && (!onWorkItems || readsWorkItems(access));
}

// The first of these people who may decide on it, else the project's owner, else the team's.
export async function pickAssignee(
  teamId: number,
  projectId: number | null,
  wanted: (string | null)[],
  onWorkItems = false,
): Promise<string | null> {
  for (const userId of new Set(wanted)) {
    if (userId && (await mayBeAssigned(userId, teamId, projectId, onWorkItems))) return userId;
  }
  const owner = projectId == null ? null : await projectOwner(projectId);
  return owner ?? (await teamOwner(teamId));
}

export async function projectOwner(projectId: number): Promise<string | null> {
  const [row] = await db
    .select({ userId: projectMember.userId })
    .from(projectMember)
    .innerJoin(user, and(eq(user.id, projectMember.userId), activeUser))
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.role, 'owner')))
    .orderBy(projectMember.createdAt, projectMember.userId)
    .limit(1);
  return row?.userId ?? null;
}

async function teamOwner(teamId: number): Promise<string | null> {
  const [row] = await db
    .select({ userId: teamMember.userId })
    .from(teamMember)
    .innerJoin(user, and(eq(user.id, teamMember.userId), activeUser))
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.role, 'owner')))
    .orderBy(teamMember.createdAt, teamMember.userId)
    .limit(1);
  return row?.userId ?? null;
}

export interface DeciderReach {
  userId: string;
  // The teams the person runs and the projects they own, whose every request they decide on.
  teamIds: Set<number>;
  projectIds: Set<number>;
  // Everything the person has access to.
  reachedTeamIds: Set<number>;
  reachedProjectIds: Set<number>;
  // The projects where they read work items, and the teams of those.
  workItemProjectIds: Set<number>;
  workItemTeamIds: Set<number>;
  internalCommentProjectIds: Set<number>;
}

export async function deciderReach(userId: string): Promise<DeciderReach> {
  const grants = await projectGrants(userId);
  const [memberships, accesses, internalProjectIds] = await Promise.all([
    db
      .select({ id: teamMember.teamId, role: teamMember.role })
      .from(teamMember)
      .where(eq(teamMember.userId, userId)),
    projectAccesses(userId, { includeArchived: true, grants }),
    internalCommentProjects(userId),
  ]);
  const run = memberships.filter(({ role }) => runsTeam(role as TeamStanding));
  const workItemProjectIds = [...accesses]
    .filter(([, access]) => readsWorkItems(access))
    .map(([id]) => id);
  const workItemTeams = await db
    .selectDistinct({ id: project.teamId })
    .from(project)
    .where(inArray(project.id, workItemProjectIds));
  const owned = [...grants].filter(([, { grant }]) => grant === 'owner').map(([id]) => id);
  return {
    userId,
    teamIds: new Set([...run.map((row) => row.id), ...owned]),
    projectIds: new Set(
      [...accesses].filter(([, access]) => access.role === 'owner').map(([id]) => id),
    ),
    reachedTeamIds: new Set([...memberships.map((row) => row.id), ...grants.keys()]),
    reachedProjectIds: new Set(accesses.keys()),
    workItemProjectIds: new Set(workItemProjectIds),
    workItemTeamIds: new Set(workItemTeams.map(({ id }) => id)),
    internalCommentProjectIds: new Set(internalProjectIds),
  };
}

// Whether the person reads work items where the request is.
export function readsItemsOf(
  reach: DeciderReach,
  { teamId, projectId }: { teamId: number; projectId: number | null },
): boolean {
  if (reach.teamIds.has(teamId)) return true;
  return projectId == null
    ? reach.workItemTeamIds.has(teamId)
    : reach.workItemProjectIds.has(projectId);
}

// Whether the person reads the internal comments and files where the request is.
export function readsInternalOf(
  reach: DeciderReach,
  { teamId, projectId }: { teamId: number; projectId: number | null },
): boolean {
  if (reach.teamIds.has(teamId)) return true;
  return projectId != null && reach.internalCommentProjectIds.has(projectId);
}

export function decidesOn(
  reach: DeciderReach,
  request: {
    teamId: number;
    projectId: number | null;
    assigneeUserId: string | null;
    action: string;
    issueId: number | null;
  },
): boolean {
  const { teamId, projectId, assigneeUserId } = request;
  const [teams, projects] = isOnWorkItems(request)
    ? [reach.workItemTeamIds, reach.workItemProjectIds]
    : [reach.reachedTeamIds, reach.reachedProjectIds];
  const reached = projectId == null ? teams.has(teamId) : projects.has(projectId);
  return (
    (assigneeUserId === reach.userId && reached) ||
    reach.teamIds.has(teamId) ||
    (projectId != null && reach.projectIds.has(projectId))
  );
}

// A condition on `agent_approval` that leaves out the requests of locked workspaces.
export async function outsideLocked(): Promise<SQL | undefined> {
  const locked = await lockedWorkspaceIds();
  if (locked.size === 0) return undefined;
  return notInArray(
    agentApproval.teamId,
    db
      .select({ id: team.id })
      .from(team)
      .where(inArray(team.workspaceId, [...locked])),
  );
}

// A condition on `agent_approval`. A request of a run about something hidden from the person,
// such as a private page, is read only by whom it waits for and whom the run was for.
export async function approvalVisibleTo(reach: DeciderReach): Promise<SQL> {
  const { userId, teamIds, projectIds } = reach;
  const isIn = (teams: Set<number>, projects: Set<number>) =>
    or(
      inArray(agentApproval.projectId, [...projects]),
      and(isNull(agentApproval.projectId), inArray(agentApproval.teamId, [...teams])),
    );
  const runSeen = or(
    isNull(agentApproval.runId),
    exists(
      db
        .select({ one: sql`1` })
        .from(agentRun)
        .where(and(eq(agentRun.id, agentApproval.runId), await runVisibleTo(userId))),
    ),
  );
  return and(
    or(
      and(
        or(eq(agentApproval.assigneeUserId, userId), eq(agentApproval.requestedByUserId, userId)),
        or(
          isIn(reach.workItemTeamIds, reach.workItemProjectIds),
          and(
            isIn(reach.reachedTeamIds, reach.reachedProjectIds),
            isNull(agentApproval.issueId),
            notInArray(agentApproval.action, workItemActions()),
          ),
        ),
      ),
      and(
        or(
          inArray(agentApproval.teamId, [...teamIds]),
          inArray(agentApproval.projectId, [...projectIds]),
        ),
        runSeen,
      ),
    ),
    await outsideLocked(),
  )!;
}
