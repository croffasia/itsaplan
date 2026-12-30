import type { DocumentDecoration } from 'elysia';
import { db, initiative, issue, project, team } from '@repo/db';
import { and, eq, exists, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { projectAccesses, requireUser, type AuthUser } from '#shared/access';
import { requiresPermission } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { getLimits } from '#shared/limits';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { hasPermission, type PermissionAction } from '#shared/permissions';
import type { ProjectAccess } from '#shared/workspace-roles';
import { assertWorkspaceOpen, lockedWorkspaceIds } from '#shared/workspace-locks';
import { getWorkspaceRole, seesWorkspace } from '#modules/workspaces/service';

// An initiative belongs to its workspace and is led by one of its teams, or by none (a
// global initiative). A person sees one when their role in one of its projects reads
// initiatives: a project of its lead team, or one holding its issues. Whoever reads
// initiatives anywhere in the workspace sees the global ones. A team-led one is changed
// through the roles in that team's projects; a global one by a role that grants
// `global_initiatives`, as owning a project or a team is not running the workspace. The
// owner and admins of the workspace see and change every one.

export interface InitiativeOwner {
  id: number;
  workspaceId: number;
  teamId: number | null;
}

export async function getInitiativeOwner(id: number): Promise<InitiativeOwner | null> {
  const [row] = await db
    .select({ id: initiative.id, workspaceId: initiative.workspaceId, teamId: initiative.teamId })
    .from(initiative)
    .where(eq(initiative.id, id));
  return row ?? null;
}

// The projects of the workspace that have initiatives on and that the person reaches, as
// this request may: an internal agent's run keeps to its own projects and an MCP call to
// the projects open to MCP. Empty while the workspace may not use initiatives.
async function workspaceInitiativeAccesses(
  workspaceId: number,
  userId: string,
  headers?: Headers,
): Promise<Map<number, ProjectAccess>> {
  if ((await getLimits(workspaceId)).blockedFeatures.includes('initiatives')) return new Map();
  const ids = await db
    .select({ id: project.id })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(eq(team.workspaceId, workspaceId), eq(project.initiativesEnabled, true)));
  const bound = headers ? boundProjectIds(headers) : null;
  const projectIds = ids.map((row) => row.id).filter((id) => bound == null || bound.includes(id));
  if (projectIds.length === 0) return new Map();
  return projectAccesses(userId, {
    projectIds,
    mcpOnly: headers ? isMcpRequest(headers) : false,
  });
}

// The projects of the workspace whose issues the person sees in an initiative: those with
// initiatives on where they read work items. Progress counts these alone.
export async function initiativeIssueProjects(
  workspaceId: number,
  userId: string,
  headers?: Headers,
): Promise<number[]> {
  return issueProjectsOf(await workspaceInitiativeAccesses(workspaceId, userId, headers));
}

function issueProjectsOf(accesses: Map<number, ProjectAccess>): number[] {
  return [...accesses]
    .filter(([, access]) => hasPermission(access.permissions, 'work_items', 'read'))
    .map(([id]) => id)
    .sort((a, b) => a - b);
}

// What the person may do to the workspace's initiatives for one action. A list marks each
// row with it, so a list across teams offers to change only what it may.
export interface InitiativeReach {
  // The projects where their role takes the action on initiatives.
  projects: number[];
  // The teams of those projects.
  teams: number[];
  globals: boolean;
  // Every initiative: the owner or an admin of the workspace.
  all: boolean;
}

export const NO_REACH: InitiativeReach = { projects: [], teams: [], globals: false, all: false };

export async function initiativeReach(
  workspaceId: number,
  userId: string,
  action: PermissionAction,
  headers?: Headers,
): Promise<InitiativeReach> {
  const accesses = await workspaceInitiativeAccesses(workspaceId, userId, headers);
  return reachOf(workspaceId, userId, action, accesses, headers);
}

// initiativeReach for 'read' and initiativeIssueProjects, with the person's projects resolved
// once.
export async function initiativeReadAccess(
  workspaceId: number,
  userId: string,
  headers?: Headers,
): Promise<{ reach: InitiativeReach; issueProjects: number[] }> {
  const accesses = await workspaceInitiativeAccesses(workspaceId, userId, headers);
  return {
    reach: await reachOf(workspaceId, userId, 'read', accesses, headers),
    issueProjects: issueProjectsOf(accesses),
  };
}

async function reachOf(
  workspaceId: number,
  userId: string,
  action: PermissionAction,
  accesses: Map<number, ProjectAccess>,
  headers?: Headers,
): Promise<InitiativeReach> {
  const allowed = [...accesses]
    .filter(([, access]) => hasPermission(access.permissions, 'initiatives', action))
    .map(([id]) => id);
  const [rows, all] = await Promise.all([
    allowed.length
      ? db
          .select({ id: project.id, teamId: project.teamId })
          .from(project)
          .where(inArray(project.id, allowed))
          .orderBy(project.id)
      : [],
    managesWorkspace(workspaceId, userId, accesses, headers),
  ]);
  // A role grants changing the global initiatives; reading them comes with reading any.
  const byRole = [...accesses.values()].some(
    (access) =>
      access.role === 'member' &&
      hasPermission(access.permissions, 'global_initiatives', action === 'read' ? 'edit' : action),
  );
  return {
    projects: rows.map((row) => row.id),
    teams: [...new Set(rows.map((row) => row.teamId))],
    globals: all || byRole || (action === 'read' && rows.length > 0),
    all,
  };
}

// The workspace role does not count for an agent's run, which acts through its projects,
// nor for an MCP call into a workspace with no project open to MCP, nor while the workspace
// is locked, as its projects then give no access either.
async function managesWorkspace(
  workspaceId: number,
  userId: string,
  accesses: Map<number, ProjectAccess>,
  headers?: Headers,
): Promise<boolean> {
  if (headers && boundProjectIds(headers) != null) return false;
  if (headers && isMcpRequest(headers) && accesses.size === 0) return false;
  if ((await getLimits(workspaceId)).blockedFeatures.includes('initiatives')) return false;
  if ((await lockedWorkspaceIds()).has(workspaceId)) return false;
  return (await getWorkspaceRole(workspaceId, userId)) !== null;
}

// Whether the reach covers an initiative led by `teamId`, null for a global one.
export function reachesTeam(reach: InitiativeReach, teamId: number | null): boolean {
  if (reach.all) return true;
  return teamId == null ? reach.globals : reach.teams.includes(teamId);
}

// The initiatives holding an issue of one of these projects.
export function holdingIssuesOf(projectIds: number[]): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(issue)
      .where(and(eq(issue.initiativeId, initiative.id), inArray(issue.projectId, projectIds))),
  );
}

// The initiatives of the workspace a read reach sees.
export function visibleInitiatives(workspaceId: number, reach: InitiativeReach): SQL {
  if (reach.all) return eq(initiative.workspaceId, workspaceId);
  const seen = or(
    reach.globals ? isNull(initiative.teamId) : undefined,
    reach.teams.length ? inArray(initiative.teamId, reach.teams) : undefined,
    reach.projects.length ? holdingIssuesOf(reach.projects) : undefined,
  );
  return seen ? and(eq(initiative.workspaceId, workspaceId), seen)! : sql`false`;
}

// The initiatives a person reaches from a project: those its team leads or that hold its
// issues, and every other one of its workspace they see. A system write, with no person,
// reaches every initiative of the workspace. `headers` keep an agent's run to its projects.
export async function reachableFromProject(
  projectId: number,
  userId: string | null,
  headers?: Headers,
): Promise<SQL> {
  const [target] = await db
    .select({ teamId: project.teamId, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  if (!target) return sql`false`;
  const inWorkspace = eq(initiative.workspaceId, target.workspaceId);
  if (userId == null) return inWorkspace;
  const reach = await initiativeReach(target.workspaceId, userId, 'read', headers);
  return and(
    inWorkspace,
    or(
      eq(initiative.teamId, target.teamId),
      holdingIssuesOf([projectId]),
      visibleInitiatives(target.workspaceId, reach),
    ),
  )!;
}

// Whether the person reaches this initiative from the project (reachableFromProject).
export async function reachesFromProject(
  projectId: number,
  initiativeId: number,
  userId: string | null,
  headers?: Headers,
): Promise<boolean> {
  const [found] = await db
    .select({ id: initiative.id })
    .from(initiative)
    .where(
      and(eq(initiative.id, initiativeId), await reachableFromProject(projectId, userId, headers)),
    );
  return found !== undefined;
}

async function seesInitiative(owner: InitiativeOwner, reach: InitiativeReach): Promise<boolean> {
  if (reachesTeam(reach, owner.teamId)) return true;
  if (reach.projects.length === 0) return false;
  const [held] = await db
    .select({ id: initiative.id })
    .from(initiative)
    .where(and(eq(initiative.id, owner.id), holdingIssuesOf(reach.projects)));
  return held != null;
}

export async function seesInitiativeOf(
  owner: InitiativeOwner,
  userId: string,
  headers?: Headers,
): Promise<boolean> {
  return seesInitiative(owner, await initiativeReach(owner.workspaceId, userId, 'read', headers));
}

// The projects an initiative is discussed in, with initiatives on: those of its lead team and
// those holding its issues, or every project of the workspace for a global initiative. A mention
// in its comments reaches their members and agents.
export async function initiativeProjectIds(owner: InitiativeOwner): Promise<number[]> {
  if ((await getLimits(owner.workspaceId)).blockedFeatures.includes('initiatives')) return [];
  const holding = exists(
    db
      .select({ one: sql`1` })
      .from(issue)
      .where(and(eq(issue.initiativeId, owner.id), eq(issue.projectId, project.id))),
  );
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(
      and(
        eq(team.workspaceId, owner.workspaceId),
        eq(project.initiativesEnabled, true),
        owner.teamId == null ? undefined : or(eq(project.teamId, owner.teamId), holding),
      ),
    )
    .orderBy(project.id);
  return rows.map((row) => row.id);
}

// Commenting on an initiative takes seeing it and a role in the workspace that edits
// initiatives, so a role that only reads them reads its discussion too. Someone from a project
// that holds its issues takes part without editing the initiative itself.
export async function assertCommentsOnInitiative(
  owner: InitiativeOwner,
  user: AuthUser | null | undefined,
  request: Request,
): Promise<void> {
  await assertInitiativeAction(owner, user, 'read', request);
  const userId = requireUser(user).id;
  if (!(await commentsOnInitiatives(owner.workspaceId, userId, request.headers))) {
    await refuse(
      owner.workspaceId,
      userId,
      'Initiative not found',
      'You do not have permission to comment on this initiative',
    );
  }
  await assertWorkspaceOpen(owner.workspaceId);
}

export async function commentsOnInitiatives(
  workspaceId: number,
  userId: string,
  headers?: Headers,
): Promise<boolean> {
  const reach = await initiativeReach(workspaceId, userId, 'edit', headers);
  return reach.all || reach.globals || reach.projects.length > 0;
}

export interface InitiativePermissions {
  read: boolean;
  // On the global initiatives.
  create: boolean;
  edit: boolean;
  delete: boolean;
  // The teams of the workspace the person creates initiatives in, by id.
  createTeams: number[];
}

export async function initiativePermissions(
  workspaceId: number,
  userId: string,
  headers?: Headers,
): Promise<InitiativePermissions> {
  const [read, create, edit, remove, teams] = await Promise.all([
    initiativeReach(workspaceId, userId, 'read', headers),
    initiativeReach(workspaceId, userId, 'create', headers),
    initiativeReach(workspaceId, userId, 'edit', headers),
    initiativeReach(workspaceId, userId, 'delete', headers),
    db.select({ id: team.id }).from(team).where(eq(team.workspaceId, workspaceId)).orderBy(team.id),
  ]);
  return {
    read: read.all || read.globals,
    create: create.globals,
    edit: edit.globals,
    delete: remove.globals,
    createTeams: teams.map((row) => row.id).filter((id) => reachesTeam(create, id)),
  };
}

// Someone who may not see the workspace gets the 404 an unknown initiative gets.
async function refuse(
  workspaceId: number,
  userId: string,
  notFound: string,
  message: string,
): Promise<never> {
  if (!(await seesWorkspace(workspaceId, userId))) throw new HttpError(404, notFound);
  throw new HttpError(403, message);
}

export async function assertReadsInitiatives(
  workspaceId: number,
  user: AuthUser | null | undefined,
  request: Request,
): Promise<void> {
  const userId = requireUser(user).id;
  const reach = await initiativeReach(workspaceId, userId, 'read', request.headers);
  if (!reach.globals) {
    await refuse(
      workspaceId,
      userId,
      'Workspace not found',
      'You do not have permission to read initiatives',
    );
  }
}

// Asserts that the person may create an initiative led by `teamId`, null for a global one.
export async function assertCreatesInitiative(
  workspaceId: number,
  teamId: number | null,
  user: AuthUser | null | undefined,
  request: Request,
): Promise<void> {
  const userId = requireUser(user).id;
  const reach = await initiativeReach(workspaceId, userId, 'create', request.headers);
  if (!reachesTeam(reach, teamId)) {
    await refuse(
      workspaceId,
      userId,
      'Workspace not found',
      teamId == null
        ? 'You do not have permission to create global initiatives in this workspace'
        : 'You do not have permission to create initiatives for this team',
    );
  }
  await assertWorkspaceOpen(workspaceId);
}

// An initiative the person does not see is a 404, whatever the action.
export async function assertInitiativeAction(
  owner: InitiativeOwner,
  user: AuthUser | null | undefined,
  action: PermissionAction,
  request: Request,
  notFound = 'Initiative not found',
): Promise<void> {
  const userId = requireUser(user).id;
  const headers = request.headers;
  const read = await initiativeReach(owner.workspaceId, userId, 'read', headers);
  if (!(await seesInitiative(owner, read))) throw new HttpError(404, notFound);
  if (action === 'read') return;
  const reach = await initiativeReach(owner.workspaceId, userId, action, headers);
  if (!reachesTeam(reach, owner.teamId)) {
    await refuse(
      owner.workspaceId,
      userId,
      notFound,
      `You do not have permission to ${action} this initiative`,
    );
  }
  await assertWorkspaceOpen(owner.workspaceId);
}

type GuardCtx = {
  params: Record<string, unknown>;
  user?: AuthUser | null;
  request: Request;
};

// The macro of a route that addresses an initiative, or something of one, by its own id:
// `initiative: "edit"`. It puts the initiative's id, workspace and lead team into the handler.
export function initiativeGuard(
  notFound: string,
  resolve: (params: Record<string, string>) => Promise<InitiativeOwner | null>,
) {
  return (action: PermissionAction) => ({
    detail: requiresPermission(['initiatives', action]) as DocumentDecoration,
    async resolve({ params, user, request }: GuardCtx) {
      const owner = await resolve(params as Record<string, string>);
      if (!owner) throw new HttpError(404, notFound);
      await assertInitiativeAction(owner, user, action, request, notFound);
      return { initiativeOwner: owner };
    },
  });
}
