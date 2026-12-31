import { db, project, projectMember, team, teamMember, workspaceManager } from '@repo/db';
import { and, eq, inArray, isNull, notInArray, type SQLWrapper } from 'drizzle-orm';
import { HttpError } from './lib';
import { getMcpOAuthToken } from './mcp-request';
import { memberPermissions } from './member-roles';
import {
  findProjectById,
  findProjectByRef,
  getProjectById,
  projectFeatures,
  type ProjectCaller,
  type ProjectRow,
  type ProjectWithCaller,
} from '#modules/projects/service';
import { featureLabel, type ProjectFeature } from './features';
import {
  assertTeamOpen,
  lockedWorkspaceIds,
  workspaceLockedError,
  workspaceLockReason,
} from './workspace-locks';
import {
  getProjectPermissions,
  getTeamPermissions,
  toMemberContext,
  type MemberRole,
} from '#modules/members/service';
import { getTeamMembership, runsTeam, type TeamStanding } from '#modules/teams/service';
import { projectGrants, workspaceGrant } from '#modules/workspaces/service';
import {
  hasPermission,
  emptyPermissions,
  resourceActions,
  PERMISSION_RESOURCES,
  type PermissionAction,
  type PermissionResource,
  type Permissions,
} from './permissions';
import {
  mergePermissions,
  projectAccess,
  projectGrantOf,
  teamAccess,
  workspaceRoleGrant,
  type ProjectAccess,
  type TeamAccess,
  type ProjectGrant,
} from './workspace-roles';

// The authenticated user carried on the request context. Populated by the
// session guard in planner.ts from the better-auth session. Access checks only
// need the id; role is the global better-auth role ("god" | "user") and is not
// used for project access (that is membership and the role in the workspace).
export interface AuthUser {
  id: string;
  email?: string | null;
  role?: string | null;
}

// Settings that decide what reaches the person's account are changed only by them, signed
// in through the browser: an API key or an agent's OAuth token must not change them.
export function requireBrowserSession(request: Request, message: string) {
  if (
    request.headers.get('authorization') ||
    request.headers.get('x-api-key') ||
    getMcpOAuthToken(request)
  ) {
    throw new HttpError(403, message);
  }
}

// Asserts a session is present, returning the user. Handlers under the planner
// run behind the session guard, but the context type still allows an absent
// user (the public raw-attachment route has none), so this narrows it and
// throws 401 when called without a session.
export function requireUser(user: AuthUser | undefined | null): AuthUser {
  if (!user) throw new HttpError(401, 'Authentication required');
  return user;
}

// Asserts the session belongs to the instance owner ("god"), the role the first
// registered user gets. It gates instance-wide administration (god mode) only and
// never bypasses a project permission check.
export function requireGod(user: AuthUser | undefined | null): AuthUser {
  const current = requireUser(user);
  if (current.role !== 'god') throw new HttpError(403, 'Instance administration is owner-only');
  return current;
}

// What the person holds in a project: their membership, raised to what their rank in its
// team and their role in the workspace grant (see workspace-roles.ts). Nobody holds
// anything in a project of a locked workspace.
export async function getProjectAccess(
  projectId: number,
  userId: string,
): Promise<ProjectAccess | null> {
  return (await heldIn(projectId, userId))?.project ?? null;
}

// The same for a team: their standing in it, raised to the workspace grant.
export async function getTeamAccess(teamId: number, userId: string): Promise<TeamAccess | null> {
  return (await teamAccesses([teamId], userId)).get(teamId) ?? null;
}

// The caller's access in several teams, in one query. A team the caller has no access to,
// or one in a locked workspace, is left out.
export async function teamAccesses(
  teamIds: number[],
  userId: string,
): Promise<Map<number, TeamAccess>> {
  const [rows, locked] = await Promise.all([
    db
      .select({
        id: team.id,
        workspaceId: team.workspaceId,
        standing: teamMember.role,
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
  const out = new Map<number, TeamAccess>();
  for (const row of rows) {
    if (locked.has(row.workspaceId)) continue;
    const grant = row.workspaceRole ? workspaceRoleGrant(row.workspaceRole) : null;
    const access = teamAccess(row.standing as TeamStanding | null, grant);
    if (access) out.set(row.id, access);
  }
  return out;
}

// getTeamAccess without the workspace lock, so a caller can refuse with 403 WORKSPACE_LOCKED only
// those with access.
export async function heldTeamAccess(teamId: number, userId: string) {
  const [standing, grant] = await Promise.all([
    getTeamMembership(teamId, userId),
    workspaceGrant(teamId, userId),
  ]);
  return teamAccess(standing, grant);
}

// What the caller holds in a project and in its team, from the rows findProjectByRef or
// findProjectById read.
function heldFrom(caller: ProjectCaller) {
  const member = caller.memberRole
    ? toMemberContext(caller.memberRole as MemberRole, caller.rolePermissions)
    : null;
  const grant = caller.workspaceRole ? workspaceRoleGrant(caller.workspaceRole) : null;
  const rank = caller.teamRank as TeamStanding | null;
  return {
    project: projectAccess(member, projectGrantOf(rank, grant)),
    team: teamAccess(rank, grant),
  };
}

// heldFrom for a project id, or null for an unknown project or one in a locked workspace.
async function heldIn(projectId: number, userId: string) {
  const found = await findProjectById(projectId, userId);
  if (!found || (await workspaceLockReason(found.workspaceId)) !== null) return null;
  return heldFrom(found.caller);
}

// A project a route resolved, with the caller's access to it and to its team. Both are null
// in a locked workspace.
export interface ResolvedProject {
  project: ProjectRow;
  access: ProjectAccess | null;
  teamAccess: TeamAccess | null;
}

// Resolves the :projectKey path param (see getProjectByRef) in one query, throwing 404 for
// an unknown project and 403 WORKSPACE_LOCKED to someone with access to one in a locked
// workspace.
async function requireProject(projectKey: string, userId: string): Promise<ResolvedProject> {
  const found = await findProjectByRef(projectKey, userId);
  if (!found) throw new HttpError(404, `Project '${projectKey}' not found`);
  return heldOpen(found);
}

// The caller's access once the workspace lock is applied. The refusal names the lock only to
// someone who would have access, so nobody else learns a locked workspace is there.
async function heldOpen(found: ProjectWithCaller): Promise<ResolvedProject> {
  const held = heldFrom(found.caller);
  const lockReason = await workspaceLockReason(found.workspaceId);
  if (lockReason === null) {
    return { project: found.project, access: held.project, teamAccess: held.team };
  }
  if (held.project) throw workspaceLockedError(lockReason);
  return { project: found.project, access: null, teamAccess: null };
}

// The project an object's id led to, with the caller's access to it, in one query. 403 for an
// unknown project, as for one the caller cannot reach.
async function requireProjectById(projectId: number, userId: string): Promise<ResolvedProject> {
  const found = await findProjectById(projectId, userId);
  if (!found) throw new HttpError(403, 'You do not have access to this project');
  return heldOpen(found);
}

// The access check of assertPermission on an access already read.
function assertHeldPermission(
  access: ProjectAccess | null,
  resource: PermissionResource,
  action: PermissionAction,
): void {
  if (!access) throw new HttpError(403, 'You do not have access to this project');
  if (access.role === 'owner') return;
  if (!hasPermission(access.permissions, resource, action)) {
    throw new HttpError(403, `You do not have permission to ${action} ${resourceLabel(resource)}`);
  }
}

// Resolves the :projectKey path param to a project the user may access, with that access.
// Throws 404 for an unknown project and 403 when the user has no access to it.
export async function resolveProjectAccess(
  projectKey: string,
  user: AuthUser | undefined | null,
): Promise<ResolvedProject & { access: ProjectAccess }> {
  const resolved = await requireProject(projectKey, requireUser(user).id);
  const { access } = resolved;
  if (!access) throw new HttpError(403, 'You do not have access to this project');
  return { ...resolved, access };
}

// resolveProjectAccess for a caller that needs only the project. Wrapped by the feature
// guard.
export async function requireProjectAccess(
  projectKey: string,
  user: AuthUser | undefined | null,
): Promise<ProjectRow> {
  return (await resolveProjectAccess(projectKey, user)).project;
}

// Resolves the :projectKey path param to a project and asserts the user is an
// owner of it. Wrapped by the projectOwner guard, used for role and member
// management. Throws 404 for an unknown project, and 403 for anyone else.
export async function requireProjectOwner(
  projectKey: string,
  user: AuthUser | undefined | null,
): Promise<ProjectRow> {
  const { project, access } = await resolveProjectAccess(projectKey, user);
  if (access.role !== 'owner') throw new HttpError(403, 'Only a project owner can do this');
  return project;
}

const ADMIN_ONLY = 'Only a project owner or a team owner or manager can do this';

const administers = (access: ProjectAccess | null, team: TeamAccess | null) =>
  access?.role === 'owner' || runsTeam(team?.role ?? null);

// Resolves the :projectKey path param to a project the caller administers: an owner
// of the project, or an owner or manager of the team that owns it. That is the
// standing the project's own settings need — MCP access and the optional sections —
// which the role matrix does not express. Wrapped by the projectAdmin guard. Throws
// 404 for an unknown project and 403 for anyone else.
export async function requireProjectAdmin(
  projectKey: string,
  user: AuthUser | undefined | null,
): Promise<ProjectRow> {
  const { project, access, teamAccess } = await requireProject(projectKey, requireUser(user).id);
  if (administers(access, teamAccess)) return project;
  throw new HttpError(403, ADMIN_ONLY);
}

// The same rule for a handler that already holds the project row: an owner of the
// project, or an owner or manager of the team that owns it. Granting project
// ownership asks for it — an owner bypasses the role matrix, so the member
// permission that fills the list must not also be able to hand that out.
export async function assertProjectAdmin(
  project: ProjectRow,
  user: AuthUser | undefined | null,
): Promise<void> {
  const held = await heldIn(project.id, requireUser(user).id);
  if (held && administers(held.project, held.team)) return;
  throw new HttpError(403, ADMIN_ONLY);
}

// Caps what a member may hand out: the permissions of a role they assign (adding a
// member, changing a role, inviting, renewing an invite, or copying an invite's link)
// must not exceed their own. Without this, anyone
// the member permission lets assign roles could grant a role more powerful than
// theirs and act through it. A project owner, or an owner or manager of the team
// (a workspace grant included), bypasses the matrix and may grant any of the team's roles.
export async function mayGrantPermissions(
  project: ProjectRow,
  user: AuthUser | undefined | null,
  target: Permissions,
): Promise<boolean> {
  const held = await heldIn(project.id, requireUser(user).id);
  if (held && administers(held.project, held.team)) return true;
  const granter = held?.project?.permissions ?? emptyPermissions();
  for (const resource of PERMISSION_RESOURCES) {
    for (const action of resourceActions(resource)) {
      if (hasPermission(target, resource, action) && !hasPermission(granter, resource, action)) {
        return false;
      }
    }
  }
  return true;
}

export async function assertGrantablePermissions(
  project: ProjectRow,
  user: AuthUser | undefined | null,
  target: Permissions,
): Promise<void> {
  if (!(await mayGrantPermissions(project, user, target))) {
    throw new HttpError(403, 'You cannot grant a role with more permissions than your own');
  }
}

// Resolves the :projectKey path param to a project the caller's team runs: an owner
// or manager of the team that owns it. A copy carries the project's configuration —
// its webhooks and their signing secrets among it — into a project of the caller's
// own, so it follows their rank in the team and no project role grants it. Wrapped
// by the teamRunsProject guard. Throws 404 for an unknown project and 403 for
// anyone else.
export async function requireTeamRunsProject(
  projectKey: string,
  user: AuthUser | undefined | null,
): Promise<ProjectRow> {
  const { project, teamAccess } = await requireProject(projectKey, requireUser(user).id);
  if (!runsTeam(teamAccess?.role ?? null))
    throw new HttpError(403, 'Only a team owner or manager can do this');
  return project;
}

// Resolves the :projectKey path param to a project whose member list the caller may
// act on: a member the role matrix allows, or an owner or manager of the team that
// owns it. The team runs its projects, so it fills them from its own member list and
// invites into them without belonging to them. Wrapped by the memberAdmin guard.
export async function requireMemberAdmin(
  projectKey: string,
  user: AuthUser | undefined | null,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<ProjectRow> {
  const { project, access, teamAccess } = await requireProject(projectKey, requireUser(user).id);
  if (!runsTeam(teamAccess?.role ?? null)) assertHeldPermission(access, resource, action);
  return project;
}

// Whether the user passes requireMemberAdmin, without throwing.
export async function checkMemberAdmin(
  project: ProjectRow,
  user: AuthUser,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<boolean> {
  if (runsTeam((await getTeamAccess(project.teamId, user.id))?.role ?? null)) return true;
  return checkPermission(project.id, user, resource, action);
}

// Resolves the :projectKey path param for a route acting on one member's own row.
// A member acts on themselves — leaving the project, saying what they do in it —
// without any member permission; anyone else needs what requireMemberAdmin asks
// for. Wrapped by the memberSelfOrAdmin guard.
export async function requireSelfOrMemberAdmin(
  projectKey: string,
  targetUserId: string,
  user: AuthUser | undefined | null,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<ProjectRow> {
  const current = requireUser(user);
  if (targetUserId === current.id) return requireProjectAccess(projectKey, current);
  return requireMemberAdmin(projectKey, current, resource, action);
}

// Denies an MCP tool call against a project out of its team's MCP reach: the team
// switched MCP off, or the project is not among the ones it covers. A no-op for
// normal web/API requests (isMcp false), so the toggles only gate the MCP surface,
// not the UI. Called by the guards after the project is resolved.
export function assertMcpEnabled(project: ProjectRow, isMcp: boolean): void {
  if (!isMcp) return;
  if (!project.teamMcpEnabled) throw new HttpError(403, 'MCP is disabled for this team');
  if (!project.mcpEnabled) throw new HttpError(403, 'MCP is disabled for this project');
}

// Denies a call against a section the project has turned off, or that the team may
// not use at all (the DTO reads a blocked section as off, which is what this reads).
// Turning a section off hides it and closes its routes: what it already holds stays
// in the database and comes back with it.
export function assertFeatureEnabled(project: ProjectRow, feature: ProjectFeature): void {
  if (projectFeatures(project)[feature]) return;
  throw new HttpError(403, `${featureLabel(feature)} are turned off for this project`);
}

// The same check for a caller that resolved only the project's id.
export async function assertProjectFeature(
  projectId: number,
  feature: ProjectFeature,
): Promise<void> {
  const project = await getProjectById(projectId);
  if (project) assertFeatureEnabled(project, feature);
}

// An archived project is read-only until it is restored: only a GET or HEAD passes.
export function assertWritable(project: ProjectRow, method: string): void {
  if (project.archivedAt && method !== 'GET' && method !== 'HEAD') {
    throw new HttpError(403, 'This project is archived; restore it to make changes');
  }
}

// The same check for a caller that resolved only the project's id.
export async function assertProjectWritable(projectId: number, method: string): Promise<void> {
  if (method === 'GET' || method === 'HEAD') return;
  const project = await getProjectById(projectId);
  if (project) assertWritable(project, method);
}

// Formats a resource key for an error message: "custom_fields" -> "custom fields".
function resourceLabel(resource: PermissionResource): string {
  return resource.replace(/_/g, ' ');
}

// Asserts the user has access to the project and it grants the given action on the
// given resource, returning the project. Owners bypass the matrix (always allowed). Throws
// 403 for anyone without access and for access that lacks the permission. The permission
// check behind the feature-local entity guards.
export async function assertPermission(
  projectId: number,
  user: AuthUser | undefined | null,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<ProjectRow> {
  const { project, access } = await requireProjectById(projectId, requireUser(user).id);
  assertHeldPermission(access, resource, action);
  return project;
}

// Asserts the user is an owner of the project, addressed by id — the parallel of
// assertPermission for a rule the role matrix cannot express, such as touching an
// entry another member owns.
export async function assertProjectOwner(
  projectId: number,
  user: AuthUser | undefined | null,
): Promise<void> {
  const { access } = await requireProjectById(projectId, requireUser(user).id);
  if (!access) throw new HttpError(403, 'You do not have access to this project');
  if (access.role !== 'owner') throw new HttpError(403, 'Only a project owner can do this');
}

// Whether the user may perform the action, without throwing. For field-level
// shaping inside a handler that is already access-gated (e.g. redacting a
// secret for callers who may read but not edit).
export async function checkPermission(
  projectId: number,
  user: AuthUser | undefined | null,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<boolean> {
  if (!user) return false;
  const ctx = await getProjectAccess(projectId, user.id);
  if (!ctx) return false;
  return ctx.role === 'owner' || hasPermission(ctx.permissions, resource, action);
}

// Resolves the :projectKey path param to a project and asserts the given
// permission in one step. Wrapped by the permission guard. Throws 404 for an
// unknown project and 403 when the permission is missing.
export async function requireProjectPermission(
  projectKey: string,
  user: AuthUser | undefined | null,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<ProjectRow> {
  const { project, access } = await requireProject(projectKey, requireUser(user).id);
  assertHeldPermission(access, resource, action);
  return project;
}

// The caller's standing in the team a :teamId route addresses, raised to the workspace
// grant (getTeamAccess).
export interface TeamMembership {
  teamId: number;
  role: TeamStanding;
  userId: string;
}

// Resolves the :teamId path param to the caller's standing in it. 404 for an
// unknown team and for one the caller has no access to: a team the caller cannot
// see should not be distinguishable from one that does not exist. Wrapped by the
// team guards.
export async function requireTeamMembership(
  teamId: number,
  user: AuthUser | undefined | null,
): Promise<TeamMembership> {
  const current = requireUser(user);
  const access = await heldTeamAccess(teamId, current.id);
  if (!access) throw new HttpError(404, 'Team not found');
  await assertTeamOpen(teamId);
  return { teamId, role: access.role, userId: current.id };
}

async function permitsInTeam(
  access: TeamAccess,
  teamId: number,
  userId: string,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<boolean> {
  if (runsTeam(access.role)) return true;
  const permissions = mergePermissions(await getTeamPermissions(teamId, userId), access.grant);
  return hasPermission(permissions, resource, action);
}

// Asserts the caller may perform the action on a resource the team owns and every
// project of it shares. Owners and managers always may — they run the team. So does
// an owner of one of its projects, whose project membership carries the full matrix.
// Anyone else — a member, and an agent, whose standing in the team grants nothing on
// its own — may when a project role of theirs in the team grants it. Wrapped by the
// teamPermission guard.
export async function requireTeamPermission(
  teamId: number,
  user: AuthUser | undefined | null,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<TeamMembership> {
  const current = requireUser(user);
  const access = await heldTeamAccess(teamId, current.id);
  if (!access) throw new HttpError(404, 'Team not found');
  await assertTeamOpen(teamId);
  if (!(await permitsInTeam(access, teamId, current.id, resource, action))) {
    throw new HttpError(403, `You do not have permission to ${action} ${resourceLabel(resource)}`);
  }
  return { teamId, role: access.role, userId: current.id };
}

// Those of the teams where requireTeamPermission lets the person through.
export async function teamsWithPermission(
  teamIds: number[],
  userId: string,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<Set<number>> {
  if (teamIds.length === 0) return new Set();
  const accesses = [...(await teamAccesses(teamIds, userId))];
  const allowed = await Promise.all(
    accesses.map(([teamId, access]) => permitsInTeam(access, teamId, userId, resource, action)),
  );
  return new Set(accesses.filter((_, index) => allowed[index]).map(([teamId]) => teamId));
}

// The projects of the team where the member holds the permission, for a team-wide read
// that shows each member only those. Null is every project: whoever runs the team, or
// holds the permission through their role in the workspace.
export async function projectsWithPermission(
  membership: TeamMembership,
  resource: PermissionResource,
  action: PermissionAction,
): Promise<number[] | null> {
  if (runsTeam(membership.role)) return null;
  const access = await getTeamAccess(membership.teamId, membership.userId);
  if (access?.grant && hasPermission(access.grant, resource, action)) return null;
  const projects = await getProjectPermissions(membership.teamId, membership.userId);
  return projects
    .filter((entry) => hasPermission(entry.permissions, resource, action))
    .map((entry) => entry.projectId);
}

// The ids of the projects the user is a member of or reaches by a grant, as a subquery.
// It starts from the user's own memberships and the granted teams, so it
// reads indexes rather than every project of the instance.
export function reachedProjectIds(userId: string, grantedTeams: number[]): SQLWrapper {
  const member = db
    .select({ id: projectMember.projectId })
    .from(projectMember)
    .where(eq(projectMember.userId, userId));
  if (grantedTeams.length === 0) return member;
  return member.union(
    db.select({ id: project.id }).from(project).where(inArray(project.teamId, grantedTeams)),
  );
}

// The access the user holds in every project they reach, as a member or by a grant,
// outside locked workspaces. mcpOnly keeps the projects open to MCP clients, `projectIds`
// the ones named, `workspaceId` those of one workspace. A caller that already read the user's
// grants passes them.
export async function projectAccesses(
  userId: string,
  opts: {
    mcpOnly?: boolean;
    includeArchived?: boolean;
    grants?: Map<number, ProjectGrant>;
    projectIds?: number[];
    workspaceId?: number;
  } = {},
): Promise<Map<number, ProjectAccess>> {
  const [grants, locked] = await Promise.all([
    opts.grants ?? projectGrants(userId),
    lockedWorkspaceIds(),
  ]);
  const rows = await db
    .select({
      id: project.id,
      teamId: project.teamId,
      role: projectMember.role,
      permissions: memberPermissions(),
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .leftJoin(
      projectMember,
      and(eq(projectMember.projectId, project.id), eq(projectMember.userId, userId)),
    )
    .where(
      and(
        opts.includeArchived ? undefined : isNull(project.archivedAt),
        opts.mcpOnly ? and(eq(project.mcpEnabled, true), eq(team.mcpEnabled, true)) : undefined,
        opts.projectIds ? inArray(project.id, opts.projectIds) : undefined,
        opts.workspaceId ? eq(team.workspaceId, opts.workspaceId) : undefined,
        inArray(project.id, reachedProjectIds(userId, [...grants.keys()])),
        locked.size > 0 ? notInArray(team.workspaceId, [...locked]) : undefined,
      ),
    );
  const out = new Map<number, ProjectAccess>();
  for (const row of rows) {
    const member = row.role ? toMemberContext(row.role as MemberRole, row.permissions) : null;
    const access = projectAccess(member, grants.get(row.teamId) ?? null);
    if (access) out.set(row.id, access);
  }
  return out;
}

// The projects of projectAccesses where the access holds each permission, by id.
export async function readableProjectIds(
  userId: string,
  required: [PermissionResource, PermissionAction][],
  opts: Parameters<typeof projectAccesses>[1] = {},
): Promise<number[]> {
  const accesses = await projectAccesses(userId, opts);
  return [...accesses]
    .filter(([, access]) =>
      required.every(([resource, action]) => hasPermission(access.permissions, resource, action)),
    )
    .map(([id]) => id)
    .sort((a, b) => a - b);
}
