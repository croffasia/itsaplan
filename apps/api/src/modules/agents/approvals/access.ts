import { agentApproval, agentRun, db, projectMember, team, teamMember } from '@repo/db';
import { and, eq, exists, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { getProjectAccess, getTeamAccess, projectAccesses } from '#shared/access';
import { runsTeam, type TeamStanding } from '#modules/teams/service';
import { projectGrants } from '#modules/workspaces/service';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import { runVisibleTo } from '../core/run-visibility';
import { isAgentUser } from '../core/service';

// Who reads a request and who decides on it. It is read by the person it waits for, the person
// the agent worked for, both while they still reach its project, and whoever runs the team or
// owns the project; all of them but the second decide. An agent never decides.

export async function mayBeAssigned(
  userId: string,
  teamId: number,
  projectId: number | null,
): Promise<boolean> {
  const access =
    projectId == null
      ? await getTeamAccess(teamId, userId)
      : await getProjectAccess(projectId, userId);
  return access !== null && !(await isAgentUser(userId));
}

// The first of these people who still reaches the project, else its owner, else the team's.
export async function pickAssignee(
  teamId: number,
  projectId: number | null,
  wanted: (string | null)[],
): Promise<string | null> {
  for (const userId of new Set(wanted)) {
    if (userId && (await mayBeAssigned(userId, teamId, projectId))) return userId;
  }
  const owner = projectId == null ? null : await projectOwner(projectId);
  return owner ?? (await teamOwner(teamId));
}

export async function projectOwner(projectId: number): Promise<string | null> {
  const [row] = await db
    .select({ userId: projectMember.userId })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.role, 'owner')))
    .orderBy(projectMember.createdAt, projectMember.userId)
    .limit(1);
  return row?.userId ?? null;
}

async function teamOwner(teamId: number): Promise<string | null> {
  const [row] = await db
    .select({ userId: teamMember.userId })
    .from(teamMember)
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
}

export async function deciderReach(userId: string): Promise<DeciderReach> {
  const grants = await projectGrants(userId);
  const [memberships, accesses] = await Promise.all([
    db
      .select({ id: teamMember.teamId, role: teamMember.role })
      .from(teamMember)
      .where(eq(teamMember.userId, userId)),
    projectAccesses(userId, { includeArchived: true, grants }),
  ]);
  const run = memberships.filter(({ role }) => runsTeam(role as TeamStanding));
  const owned = [...grants].filter(([, { grant }]) => grant === 'owner').map(([id]) => id);
  return {
    userId,
    teamIds: new Set([...run.map((row) => row.id), ...owned]),
    projectIds: new Set(
      [...accesses].filter(([, access]) => access.role === 'owner').map(([id]) => id),
    ),
    reachedTeamIds: new Set([...memberships.map((row) => row.id), ...grants.keys()]),
    reachedProjectIds: new Set(accesses.keys()),
  };
}

export function decidesOn(
  reach: DeciderReach,
  request: { teamId: number; projectId: number | null; assigneeUserId: string | null },
): boolean {
  const { teamId, projectId, assigneeUserId } = request;
  const reached =
    projectId == null ? reach.reachedTeamIds.has(teamId) : reach.reachedProjectIds.has(projectId);
  return (
    (assigneeUserId === reach.userId && reached) ||
    reach.teamIds.has(teamId) ||
    (projectId != null && reach.projectIds.has(projectId))
  );
}

// A condition on `agent_approval`. A request of a run about something hidden from the person,
// such as a private page, is read only by whom it waits for and whom the run was for.
export async function approvalVisibleTo(reach: DeciderReach): Promise<SQL> {
  const { userId, teamIds, projectIds, reachedTeamIds, reachedProjectIds } = reach;
  const runSeen = or(
    isNull(agentApproval.runId),
    exists(
      db
        .select({ one: sql`1` })
        .from(agentRun)
        .where(and(eq(agentRun.id, agentApproval.runId), await runVisibleTo(userId))),
    ),
  );
  const locked = await lockedWorkspaceIds();
  return and(
    or(
      and(
        or(eq(agentApproval.assigneeUserId, userId), eq(agentApproval.requestedByUserId, userId)),
        or(
          inArray(agentApproval.projectId, [...reachedProjectIds]),
          and(isNull(agentApproval.projectId), inArray(agentApproval.teamId, [...reachedTeamIds])),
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
    locked.size === 0
      ? undefined
      : notInArray(
          agentApproval.teamId,
          db
            .select({ id: team.id })
            .from(team)
            .where(inArray(team.workspaceId, [...locked])),
        ),
  )!;
}
