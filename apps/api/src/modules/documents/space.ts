import {
  db,
  documentSpace,
  documentSpaceEditor,
  project,
  projectDocument,
  team,
  teamMember,
  workspace,
  workspaceManager,
  type DbExecutor,
} from '@repo/db';
import { and, asc, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { assertPermission, getProjectAccess, heldTeamAccess, type AuthUser } from '#shared/access';
import { assertReachable, permissionDetail } from '#shared/guards';
import { getLimits } from '#shared/limits';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { hasPermission } from '#shared/permissions';
import { HttpError } from '#shared/lib';
import { assertWorkspaceOpen, lockedWorkspaceIds } from '#shared/workspace-locks';
import { getTeamPermissions } from '#modules/members/service';
import type { ProjectRow } from '#modules/projects/service';
import { runsTeam, teamMcpEnabled } from '#modules/teams/service';
import { getWorkspaceRole } from '#modules/workspaces/service';

// Where a page is: a project (projectId set), a team (teamId set, no project) or the
// workspace (neither). The columns of project_document carry the same three ids.
export interface DocumentSpace {
  workspaceId: number;
  teamId: number | null;
  projectId: number | null;
}

export type DocumentAction = 'read' | 'create' | 'edit' | 'delete';

export type DocumentRights = Record<DocumentAction, boolean>;

// What the caller may do in a space. `manage` acts on someone else's public page: the owner of
// a project, the admins of a team or of the workspace space.
export interface SpaceAccess {
  space: DocumentSpace;
  project: ProjectRow | null;
  rights: DocumentRights;
  manage: boolean;
}

export type EditorsMode = 'everyone' | 'selected';

export interface SpaceEditors {
  editors: EditorsMode;
  editorIds: string[];
}

export function spaceOf(row: DocumentSpace): DocumentSpace {
  return { workspaceId: row.workspaceId, teamId: row.teamId, projectId: row.projectId };
}

export function projectSpace(row: {
  id: number;
  teamId: number;
  workspaceId: number;
}): DocumentSpace {
  return { workspaceId: row.workspaceId, teamId: row.teamId, projectId: row.id };
}

export function teamSpace(teamId: number, workspaceId: number): DocumentSpace {
  return { workspaceId, teamId, projectId: null };
}

export function workspaceSpace(workspaceId: number): DocumentSpace {
  return { workspaceId, teamId: null, projectId: null };
}

export function sameSpace(left: DocumentSpace, right: DocumentSpace): boolean {
  return (
    left.workspaceId === right.workspaceId &&
    left.teamId === right.teamId &&
    left.projectId === right.projectId
  );
}

type SpaceColumns = { workspaceId: AnyPgColumn; teamId: AnyPgColumn; projectId: AnyPgColumn };

// The pages of one space. `page` is an alias of the table in a subquery.
export function inSpace(space: DocumentSpace, page: SpaceColumns = projectDocument): SQL {
  if (space.projectId !== null) return eq(page.projectId, space.projectId);
  if (space.teamId !== null) return and(eq(page.teamId, space.teamId), isNull(page.projectId))!;
  return and(eq(page.workspaceId, space.workspaceId), isNull(page.teamId))!;
}

// The pages of any of these spaces.
export function inSpaces(spaces: DocumentSpace[], page: SpaceColumns = projectDocument): SQL {
  const projectIds = spaces.flatMap((s) => (s.projectId !== null ? [s.projectId] : []));
  const teamIds = spaces.flatMap((s) =>
    s.projectId === null && s.teamId !== null ? [s.teamId] : [],
  );
  const workspaceIds = spaces.flatMap((s) => (s.teamId === null ? [s.workspaceId] : []));
  const parts: SQL[] = [];
  if (projectIds.length > 0) parts.push(inArray(page.projectId, projectIds));
  if (teamIds.length > 0) parts.push(and(inArray(page.teamId, teamIds), isNull(page.projectId))!);
  if (workspaceIds.length > 0) {
    parts.push(and(inArray(page.workspaceId, workspaceIds), isNull(page.teamId))!);
  }
  return parts.length === 0 ? sql`false` : or(...parts)!;
}

const TREE_LOCK = { project: 1_145_390_931, team: 1_145_390_935, workspace: 1_145_390_936 };

function treeLockKey(space: DocumentSpace): [number, number] {
  if (space.projectId !== null) return [TREE_LOCK.project, space.projectId];
  if (space.teamId !== null) return [TREE_LOCK.team, space.teamId];
  return [TREE_LOCK.workspace, space.workspaceId];
}

// Serialises the writes that reshape one space's tree. Several spaces are locked in one order,
// the order of the revision triggers: projects, teams, the workspace, each kind by id. Writers
// take an actor lock before it (see lockDocumentActors).
export async function lockDocumentTrees(
  executor: DbExecutor,
  spaces: DocumentSpace[],
): Promise<void> {
  const keys = new Map<string, [number, number]>();
  for (const space of spaces) {
    const key = treeLockKey(space);
    keys.set(key.join(':'), key);
  }
  const ordered = [...keys.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [namespace, id] of ordered) {
    await executor.execute(sql`select pg_advisory_xact_lock(${namespace}, ${id})`);
  }
}

// The space of a page the user sees, or null for a missing page and a private one they are not
// let into.
export async function visibleDocumentSpace(
  documentId: number,
  visible: SQL | undefined,
): Promise<DocumentSpace | null> {
  const [row] = await db
    .select({
      workspaceId: projectDocument.workspaceId,
      teamId: projectDocument.teamId,
      projectId: projectDocument.projectId,
    })
    .from(projectDocument)
    .where(and(eq(projectDocument.id, documentId), visible));
  return row ?? null;
}

const EVERYONE: SpaceEditors = { editors: 'everyone', editorIds: [] };

function settingsRow(space: DocumentSpace) {
  return space.teamId !== null
    ? eq(documentSpace.teamId, space.teamId)
    : and(eq(documentSpace.workspaceId, space.workspaceId), isNull(documentSpace.teamId))!;
}

// Who edits a team space or the workspace space besides its admins.
export async function getSpaceEditors(space: DocumentSpace): Promise<SpaceEditors> {
  if (space.projectId !== null) return EVERYONE;
  const [row] = await db
    .select({ id: documentSpace.id, editors: documentSpace.editors })
    .from(documentSpace)
    .where(settingsRow(space));
  if (!row) return EVERYONE;
  const editors = await db
    .select({ userId: documentSpaceEditor.userId })
    .from(documentSpaceEditor)
    .where(eq(documentSpaceEditor.spaceId, row.id))
    .orderBy(asc(documentSpaceEditor.userId));
  return { editors: row.editors as EditorsMode, editorIds: editors.map((e) => e.userId) };
}

export async function setSpaceEditors(space: DocumentSpace, next: SpaceEditors): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(documentSpace)
      .values({ workspaceId: space.workspaceId, teamId: space.teamId, editors: next.editors })
      .onConflictDoUpdate({
        target: space.teamId !== null ? documentSpace.teamId : documentSpace.workspaceId,
        targetWhere:
          space.teamId !== null
            ? sql`${documentSpace.teamId} IS NOT NULL`
            : sql`${documentSpace.teamId} IS NULL`,
        set: { editors: next.editors, updatedAt: new Date() },
      })
      .returning({ id: documentSpace.id });
    await tx.delete(documentSpaceEditor).where(eq(documentSpaceEditor.spaceId, row!.id));
    const ids = [...new Set(next.editorIds)];
    if (ids.length > 0) {
      await tx
        .insert(documentSpaceEditor)
        .values(ids.map((userId) => ({ spaceId: row!.id, userId })));
    }
  });
}

const NONE: DocumentRights = { read: false, create: false, edit: false, delete: false };

// A project member's rights on Docs, from their role matrix.
export function documentRightsOf(permissions: {
  documents?: Partial<DocumentRights>;
}): DocumentRights {
  return { ...NONE, ...permissions.documents };
}

function rightsOf(read: boolean, write: boolean): DocumentRights {
  return { read, create: write, edit: write, delete: write };
}

// An agent edits a page only as its role lets it, wherever the page is.
async function agentEdits(teamId: number, userId: string): Promise<boolean> {
  return hasPermission(await getTeamPermissions(teamId, userId), 'documents', 'edit');
}

function editorsLet(settings: SpaceEditors, userId: string): boolean {
  return settings.editors === 'everyone' || settings.editorIds.includes(userId);
}

// A team space: its members read it; its owner and managers run it; the rest edit as the space's
// editors setting says. A workspace admin with no place in the team only reads, as in its projects.
async function teamRights(space: DocumentSpace, userId: string) {
  const [access, settings] = await Promise.all([
    heldTeamAccess(space.teamId!, userId),
    getSpaceEditors(space),
  ]);
  if (!access) return null;
  const manage = runsTeam(access.role);
  let write = manage;
  if (!manage && access.via === 'member' && editorsLet(settings, userId)) {
    write = access.role !== 'agent' || (await agentEdits(space.teamId!, userId));
  }
  return { rights: rightsOf(true, write), manage };
}

// The ranks the person holds in the teams of a workspace, an agent's included.
async function workspaceRanks(workspaceId: number, userId: string) {
  return db
    .select({ teamId: teamMember.teamId, role: teamMember.role })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(and(eq(team.workspaceId, workspaceId), eq(teamMember.userId, userId)));
}

// The workspace space: everyone in the workspace reads it; its owner and admins run it; the rest
// edit as the space's editors setting says.
async function workspaceRights(space: DocumentSpace, userId: string) {
  const [role, ranks, settings] = await Promise.all([
    getWorkspaceRole(space.workspaceId, userId),
    workspaceRanks(space.workspaceId, userId),
    getSpaceEditors(space),
  ]);
  if (role === null && ranks.length === 0) return null;
  const manage = role === 'owner' || role === 'admin';
  let write = manage;
  if (!manage && ranks.length > 0 && editorsLet(settings, userId)) {
    const agentTeam = ranks.find((rank) => rank.role === 'agent')?.teamId;
    write = agentTeam === undefined || (await agentEdits(agentTeam, userId));
  }
  return { rights: rightsOf(true, write), manage };
}

// What the person may do in a team space or the workspace space, the workspace lock aside.
async function heldSpaceAccess(space: DocumentSpace, userId: string) {
  const held =
    space.teamId !== null ? await teamRights(space, userId) : await workspaceRights(space, userId);
  return held ? { space, ...held } : null;
}

// What the person may do in a space, or null when they do not reach it.
export async function getSpaceAccess(
  space: DocumentSpace,
  userId: string,
): Promise<Omit<SpaceAccess, 'project'> | null> {
  if (space.projectId !== null) {
    const access = await getProjectAccess(space.projectId, userId);
    if (!access) return null;
    return {
      space,
      rights: documentRightsOf(access.permissions),
      manage: access.role === 'owner',
    };
  }
  if ((await lockedWorkspaceIds()).has(space.workspaceId)) return null;
  return heldSpaceAccess(space, userId);
}

// An internal agent's run works in its projects: of a team space and the workspace space it
// reaches those of its projects' teams and workspace.
async function assertSpaceCarried(space: DocumentSpace, headers: Headers): Promise<void> {
  const bound = boundProjectIds(headers);
  if (bound !== null) {
    const rows = await db
      .select({ teamId: project.teamId, workspaceId: team.workspaceId })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(inArray(project.id, bound));
    const reached = rows.some((row) =>
      space.teamId !== null ? row.teamId === space.teamId : row.workspaceId === space.workspaceId,
    );
    if (!reached) throw new HttpError(403, 'Outside the projects this run works in');
  }
  if (space.teamId !== null && isMcpRequest(headers) && !(await teamMcpEnabled(space.teamId))) {
    throw new HttpError(403, 'MCP is disabled for this team');
  }
}

// Checks the caller may take `action` in the space, as a route guard does: a project space by
// the role matrix and the project's own gates, a team or workspace space by its rights.
// `whileOff` lets the call through while the Docs are turned off, for what closes something.
export async function requireSpaceAccess(
  space: DocumentSpace,
  user: AuthUser | undefined | null,
  action: DocumentAction,
  request: Request,
  whileOff = false,
): Promise<SpaceAccess> {
  if (!user) throw new HttpError(401, 'Authentication required');
  if (space.projectId !== null) {
    const found = await assertPermission(space.projectId, user, 'documents', action);
    assertReachable(found, request, whileOff ? undefined : 'documents');
    const access = await getSpaceAccess(space, user.id);
    return { ...access!, project: found };
  }
  const access = await heldSpaceAccess(space, user.id);
  if (!access) throw new HttpError(404, 'Document space not found');
  // After the access check, as for project pages, so only someone with access learns of the lock.
  await assertWorkspaceOpen(space.workspaceId);
  if (!whileOff && (await getLimits(space.workspaceId)).blockedFeatures.includes('documents')) {
    throw new HttpError(403, 'Docs are turned off for this workspace');
  }
  if (!access.rights[action]) {
    throw new HttpError(403, `You do not have permission to ${action} documents here`);
  }
  await assertSpaceCarried(space, request.headers);
  return { ...access, project: null };
}

// The members of a team space or the workspace space: the people in the team, or in any team of
// the workspace, agents left out. They are who may be picked to edit it.
export async function spaceMemberIds(
  space: DocumentSpace,
  executor: DbExecutor = db,
): Promise<string[]> {
  const rows = await executor
    .select({ userId: teamMember.userId })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(
      and(
        space.teamId !== null
          ? eq(teamMember.teamId, space.teamId)
          : eq(team.workspaceId, space.workspaceId),
        ne(teamMember.role, 'agent'),
      ),
    );
  return [...new Set(rows.map((row) => row.userId))];
}

// The people who read a team space or the workspace space: its members and the workspace's
// owner and admins.
export async function spaceReaderIds(
  space: DocumentSpace,
  executor: DbExecutor = db,
): Promise<string[]> {
  const [members, managers] = await Promise.all([
    spaceMemberIds(space, executor),
    executor
      .select({ userId: workspaceManager.userId })
      .from(workspaceManager)
      .where(eq(workspaceManager.workspaceId, space.workspaceId)),
  ]);
  return [...new Set([...members, ...managers.map((row) => row.userId)])];
}

// The space of a team, or null for an unknown team.
export async function teamSpaceOf(teamId: number): Promise<DocumentSpace | null> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  return row ? teamSpace(teamId, row.workspaceId) : null;
}

// The workspace's own space, or null for an unknown workspace.
export async function workspaceSpaceOf(workspaceId: number): Promise<DocumentSpace | null> {
  const [row] = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  return row ? workspaceSpace(workspaceId) : null;
}

// The workspace's own space and the team spaces of a workspace the person reads, with what
// they may do in each. Project spaces are read through their projects.
export async function readableSpaces(
  workspaceId: number,
  userId: string,
): Promise<Omit<SpaceAccess, 'project'>[]> {
  if ((await getLimits(workspaceId)).blockedFeatures.includes('documents')) return [];
  const teams = await db
    .select({ id: team.id })
    .from(team)
    .where(eq(team.workspaceId, workspaceId))
    .orderBy(asc(team.id));
  const spaces = [
    workspaceSpace(workspaceId),
    ...teams.map((row) => teamSpace(row.id, workspaceId)),
  ];
  const accesses = await Promise.all(spaces.map((space) => getSpaceAccess(space, userId)));
  return accesses.filter((access) => access !== null);
}

// A route macro for Docs addressed by a page id, a team or a workspace: `find` names the space
// from the route params (null when it is not found, or the page is one the caller may not see),
// and the caller must hold `action` there. The handler reads what they may do from `docs`.
// `projectSpace: false` marks a guard that only finds team or workspace spaces. There a person
// writes by their team or workspace standing and an agent also needs `documents` `edit`, so no
// one matrix pair describes the route and the guard publishes none.
export function spaceGuard(
  notFound: string,
  find: (
    params: Record<string, unknown>,
    user: AuthUser | null | undefined,
  ) => Promise<DocumentSpace | null>,
  options: {
    check?: (space: DocumentSpace) => Promise<void>;
    whileOff?: boolean;
    projectSpace?: boolean;
  } = {},
) {
  return (action: DocumentAction) => ({
    ...(options.projectSpace === false ? {} : permissionDetail(['documents', action])),
    async resolve({
      params,
      user,
      request,
    }: {
      params: Record<string, unknown>;
      user?: AuthUser | null;
      request: Request;
    }) {
      const space = await find(params, user);
      if (!space) throw new HttpError(404, notFound);
      const docs = await requireSpaceAccess(space, user, action, request, options.whileOff);
      await options.check?.(space);
      return { docs };
    },
  });
}

// The space a page moves to: a project or a team of the page's workspace, or the workspace's own
// Docs when neither is named. Null for an unknown project or team.
export async function moveTargetSpace(
  workspaceId: number,
  target: { projectId?: number; teamId?: number },
): Promise<DocumentSpace | null> {
  if (target.projectId !== undefined && target.teamId !== undefined) {
    throw new HttpError(400, 'Name a project or a team, not both');
  }
  if (target.projectId !== undefined) {
    const [row] = await db
      .select({ teamId: project.teamId, workspaceId: team.workspaceId })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(eq(project.id, target.projectId));
    return row ? { ...row, projectId: target.projectId } : null;
  }
  if (target.teamId !== undefined) return teamSpaceOf(target.teamId);
  return workspaceSpace(workspaceId);
}

// Changes who edits a team space or the workspace space. Only its admins do this, and only the
// space's members can be its editors. An editor who has since left is dropped, so the admins can
// still save the list. The list is kept while everyone edits, so choosing people again restores it.
export async function updateSpaceEditors(
  access: SpaceAccess,
  next: { editors: EditorsMode; editorIds?: string[] },
): Promise<void> {
  if (!access.manage) {
    throw new HttpError(403, 'Only the admins of these Docs can change who edits them');
  }
  const [members, current] = await Promise.all([
    spaceMemberIds(access.space).then((ids) => new Set(ids)),
    getSpaceEditors(access.space),
  ]);
  const requested = next.editorIds ?? current.editorIds;
  if (requested.some((id) => !members.has(id) && !current.editorIds.includes(id))) {
    throw new HttpError(400, 'Only the members of these Docs can edit them');
  }
  await setSpaceEditors(access.space, {
    editors: next.editors,
    editorIds: requested.filter((id) => members.has(id)),
  });
}
