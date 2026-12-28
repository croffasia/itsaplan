import type { DocumentDecoration } from 'elysia';
import { db, project, team, teamMember, workspaceManager } from '@repo/db';
import { and, eq, inArray } from 'drizzle-orm';
import { assertPermission, projectAccesses, requireUser, type AuthUser } from '#shared/access';
import { assertReachable, requiresPermission } from '#shared/guards';
import { featureLabel } from '#shared/features';
import { HttpError } from '#shared/lib';
import { getLimits, getTeamLimits } from '#shared/limits';
import { boundProjectIds, isMcpRequest, noteWorkedProjects } from '#shared/mcp-request';
import { hasPermission, type PermissionAction, type PermissionResource } from '#shared/permissions';
import type { ProjectAccess } from '#shared/workspace-roles';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import { runsTeam, type TeamStanding } from '#modules/teams/service';
import { getCycleRef, type CycleOwner, type CycleReach } from './service';

// A project's cycle is read through the person's role in that project, a team cycle
// through their roles in the team's projects that have cycles on. Whoever runs the team,
// its owner and managers and the owner and admins of its workspace, creates, changes and
// deletes the cycles of the team and of its projects with no role that grants it. Anyone
// else changes a project's cycles by a role there that grants `cycles`, and the team's by
// a role in one of its projects that grants `team_cycles`, as `global_initiatives` grants
// changing the workspace's initiatives. They count, and an action moves, only the issues of
// the projects where they read cycles, so a team cycle never shows or moves an issue of a
// project they do not reach. An agent's run keeps to its own projects and the roles it
// holds there, and an MCP call to the projects open to MCP.

const allows = (access: ProjectAccess, resource: PermissionResource, action: PermissionAction) =>
  access.role === 'owner' || hasPermission(access.permissions, resource, action);

function allowing(
  accesses: Map<number, ProjectAccess>,
  resource: PermissionResource,
  action: PermissionAction,
): number[] {
  return [...accesses]
    .filter(([, access]) => allows(access, resource, action))
    .map(([id]) => id)
    .sort((a, b) => a - b);
}

// The teams among these whose cycles the person runs.
async function runningTeams(
  teamIds: number[],
  userId: string,
  headers: Headers,
): Promise<Set<number>> {
  if (teamIds.length === 0 || boundProjectIds(headers) != null) return new Set();
  const [rows, locked] = await Promise.all([
    db
      .select({
        id: team.id,
        workspaceId: team.workspaceId,
        rank: teamMember.role,
        workspaceRole: workspaceManager.role,
      })
      .from(team)
      .leftJoin(teamMember, and(eq(teamMember.teamId, team.id), eq(teamMember.userId, userId)))
      .leftJoin(
        workspaceManager,
        and(
          eq(workspaceManager.workspaceId, team.workspaceId),
          eq(workspaceManager.userId, userId),
        ),
      )
      .where(inArray(team.id, teamIds)),
    lockedWorkspaceIds(),
  ]);
  return new Set(
    rows
      .filter(
        (row) =>
          !locked.has(row.workspaceId) &&
          (row.workspaceRole != null || runsTeam(row.rank as TeamStanding | null)),
      )
      .map((row) => row.id),
  );
}

// Owning a project is not running its team, so only a member's role grants it.
const grantsTeamCycles = (access: ProjectAccess, action: PermissionAction) =>
  access.role === 'member' && hasPermission(access.permissions, 'team_cycles', action);

// A workspace whose limits block cycles has them off in every project, as mapProject reads
// the stored switch.
export async function cyclesBlocked(workspaceId: number): Promise<boolean> {
  return (await getLimits(workspaceId)).blockedFeatures.includes('cycles');
}

async function teamCycleAccesses(
  teamId: number,
  userId: string,
  headers: Headers,
): Promise<Map<number, ProjectAccess>> {
  const bound = boundProjectIds(headers);
  const rows = await db
    .select({ id: project.id, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(eq(project.teamId, teamId), eq(project.cyclesEnabled, true)));
  const ids = rows.map((row) => row.id).filter((id) => bound == null || bound.includes(id));
  if (ids.length === 0 || (await cyclesBlocked(rows[0]!.workspaceId))) return new Map();
  return projectAccesses(userId, { projectIds: ids, mcpOnly: isMcpRequest(headers) });
}

// The projects whose issues a project's cycle list counts: the project, and for its team's
// cycles every project of the team where the person reads cycles, as the cycle's own page
// counts them. `named` keeps those whose issues the person also reads by name.
export async function projectReach(
  p: { id: number; teamId: number },
  userId: string,
  headers: Headers,
): Promise<Pick<CycleReach, 'counted' | 'named'>> {
  const accesses = await teamCycleAccesses(p.teamId, userId, headers);
  const counted = [...new Set([p.id, ...allowing(accesses, 'cycles', 'read')])].sort(
    (a, b) => a - b,
  );
  const named = allowing(accesses, 'work_items', 'read').filter((id) => counted.includes(id));
  return { counted, named };
}

export async function projectCounted(
  p: { id: number; teamId: number },
  userId: string,
  headers: Headers,
): Promise<number[]> {
  return (await projectReach(p, userId, headers)).counted;
}

// What a person holds of one cycle for an action.
export interface CycleHold {
  owner: CycleOwner;
  // The projects whose issues they count in the cycle and an action moves: those where
  // they read cycles.
  counted: number[];
  // The projects whose issues they read by name, for the report.
  named: number[];
}

// Asserts the action on the team's cycles, and returns the projects it reaches. Someone
// who reads no cycles of the team gets a 404 with `notFound`, as if it did not exist.
export async function assertTeamCycles(
  teamId: number,
  user: AuthUser | null | undefined,
  action: PermissionAction,
  request: Request,
  notFound: string,
): Promise<Omit<CycleHold, 'owner'>> {
  const userId = requireUser(user).id;
  const accesses = await teamCycleAccesses(teamId, userId, request.headers);
  const counted = allowing(accesses, 'cycles', 'read');
  if (counted.length === 0) throw new HttpError(404, notFound);
  if (
    action !== 'read' &&
    ![...accesses.values()].some((access) => grantsTeamCycles(access, action)) &&
    !(await runningTeams([teamId], userId, request.headers)).has(teamId)
  )
    throw new HttpError(403, `You do not have permission to ${action} cycles of this team`);
  noteWorkedProjects(request.headers, counted);
  const named = allowing(accesses, 'work_items', 'read').filter((id) => counted.includes(id));
  return { counted, named };
}

// Asserts that the person runs the team's cycles, as switching its cycle mode takes.
export async function assertRunsTeamCycles(
  teamId: number,
  user: AuthUser | null | undefined,
  headers: Headers,
): Promise<void> {
  if (!(await runningTeams([teamId], requireUser(user).id, headers)).has(teamId))
    throw new HttpError(
      403,
      'Only owners and managers of the team and owners and admins of its workspace can do this',
    );
  if ((await getTeamLimits(teamId)).blockedFeatures.includes('cycles'))
    throw new HttpError(403, `${featureLabel('cycles')} are turned off for this workspace`);
}

export async function assertProjectCycles(
  p: { id: number; teamId: number },
  user: AuthUser | null | undefined,
  action: PermissionAction,
  headers: Headers,
): Promise<void> {
  const userId = requireUser(user).id;
  if ((await runningTeams([p.teamId], userId, headers)).has(p.teamId)) return;
  await assertPermission(p.id, user, 'cycles', action);
}

async function holdCycle(
  cycleId: number,
  user: AuthUser | null | undefined,
  action: PermissionAction,
  request: Request,
): Promise<CycleHold> {
  const ref = await getCycleRef(cycleId);
  if (!ref) throw new HttpError(404, 'Cycle not found');
  if (ref.teamId != null) {
    const held = await assertTeamCycles(ref.teamId, user, action, request, 'Cycle not found');
    return { owner: { teamId: ref.teamId }, ...held };
  }
  const projectId = ref.projectId!;
  const found = await assertPermission(projectId, user, 'cycles', 'read');
  assertReachable(found, request, 'cycles');
  if (action !== 'read') await assertProjectCycles(found, user, action, request.headers);
  return { owner: { projectId }, counted: [projectId], named: [] };
}

// Resolves `hold` for the handler. `named` is left empty for a project's cycle: its report
// asserts work item read on the project itself.
export function cycleGuard(action: PermissionAction) {
  return {
    detail: requiresPermission(['cycles', action]) as DocumentDecoration,
    async resolve({
      params,
      user,
      request,
    }: {
      params: Record<string, unknown>;
      user?: AuthUser | null;
      request: Request;
    }) {
      return { hold: await holdCycle(Number(params.cycleId), user, action, request) };
    },
  };
}

// The cycles a person reads across projects: the own cycles of the projects with cycles on
// where they read cycles, and the team cycles of those projects' teams. `workspaceId` keeps
// one workspace, `ids` the listed projects.
export async function cycleReach(
  userId: string,
  headers: Headers,
  opts: { workspaceId?: number; ids?: number[] | null } = {},
): Promise<CycleReach> {
  const bound = boundProjectIds(headers);
  const accesses = await projectAccesses(userId, { mcpOnly: isMcpRequest(headers) });
  const readable = allowing(accesses, 'cycles', 'read').filter(
    (id) => (bound == null || bound.includes(id)) && (opts.ids == null || opts.ids.includes(id)),
  );
  if (readable.length === 0) return { projects: [], teams: [], counted: [], named: [] };
  const found = await db
    .select({ id: project.id, teamId: project.teamId, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(
      and(
        inArray(project.id, readable),
        eq(project.cyclesEnabled, true),
        opts.workspaceId == null ? undefined : eq(team.workspaceId, opts.workspaceId),
      ),
    )
    .orderBy(project.id);
  const workspaces = [...new Set(found.map((row) => row.workspaceId))];
  const blocked = await Promise.all(workspaces.map(cyclesBlocked));
  const rows = found.filter((row) => !blocked[workspaces.indexOf(row.workspaceId)]);
  const ids = rows.map((row) => row.id);
  noteWorkedProjects(headers, ids);
  const named = allowing(accesses, 'work_items', 'read').filter((id) => ids.includes(id));
  return { projects: ids, teams: [...new Set(rows.map((row) => row.teamId))], counted: ids, named };
}

export interface CyclePermissions {
  createTeams: number[];
  editTeams: number[];
  deleteTeams: number[];
  createProjects: number[];
  editProjects: number[];
  deleteProjects: number[];
}

// What the person may do to the cycles of the workspace, by owner: the teams running team
// cycles and the projects running their own, by id. Read as assertTeamCycles and
// assertProjectCycles decide.
export async function cyclePermissions(
  workspaceId: number,
  userId: string,
  headers: Headers,
): Promise<CyclePermissions> {
  const bound = boundProjectIds(headers);
  const accesses = await projectAccesses(userId, { mcpOnly: isMcpRequest(headers) });
  const rows =
    accesses.size === 0 || (await cyclesBlocked(workspaceId))
      ? []
      : await db
          .select({ id: project.id, teamId: team.id, teamCycles: team.teamCycles })
          .from(project)
          .innerJoin(team, eq(team.id, project.teamId))
          .where(
            and(
              inArray(project.id, [...accesses.keys()]),
              eq(project.cyclesEnabled, true),
              eq(team.workspaceId, workspaceId),
            ),
          )
          .orderBy(team.id, project.id);
  const reached = rows.filter((row) => bound == null || bound.includes(row.id));
  const running = await runningTeams(
    [...new Set(reached.map((row) => row.teamId))],
    userId,
    headers,
  );
  const teams = (action: PermissionAction) => [
    ...new Set(
      reached
        .filter(
          (row) =>
            row.teamCycles &&
            (running.has(row.teamId) || grantsTeamCycles(accesses.get(row.id)!, action)),
        )
        .map((row) => row.teamId),
    ),
  ];
  const projects = (action: PermissionAction) =>
    reached
      .filter(
        (row) =>
          !row.teamCycles &&
          (running.has(row.teamId) || allows(accesses.get(row.id)!, 'cycles', action)),
      )
      .map((row) => row.id);
  return {
    createTeams: teams('create'),
    editTeams: teams('edit'),
    deleteTeams: teams('delete'),
    createProjects: projects('create'),
    editProjects: projects('edit'),
    deleteProjects: projects('delete'),
  };
}
