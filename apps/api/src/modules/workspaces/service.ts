import { forgetPersonalWorkspace } from '@repo/auth';
import {
  agentSkill,
  aiAgent,
  db,
  documentAsset,
  lockWorkspaceStorage,
  initiative,
  isReservedSlug,
  previousSlugAfter,
  releaseSlug,
  slugTaken,
  project,
  projectDocument,
  team,
  teamMember,
  user,
  workspace,
  workspaceManager,
  type DbExecutor,
} from '@repo/db';
import {
  and,
  asc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  ne,
  notExists,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { deleteObjects } from '@repo/storage';
import { requireUser, type AuthUser } from '#shared/access';
import { HttpError, iso, likePattern, pgErrorCode } from '#shared/lib';
import type { JoinRequestResponders } from '#shared/join-request-responders';
import { getLimits, tightestLimit } from '#shared/limits';
import {
  assertWorkspaceOpen,
  forgetWorkspaceLocks,
  lockedWorkspaceIds,
} from '#shared/workspace-locks';
import { workspaceSkillObjectKeys } from '#modules/agents/skills/service';
import { getAgentSettings, getSharingSettings } from '#modules/settings/service';
import {
  deleteUnusedAvatars,
  removeAvatarImage,
  uploadAvatarImage,
} from '#modules/avatars/service';
import {
  projectGrantOf,
  workspaceRoleGrant,
  type ProjectGrant,
  type WorkspaceGrant,
} from '#shared/workspace-roles';
import { notifyPendingJoinRequests } from '#modules/join-requests/service';
import type { MemberSource } from '#modules/members/service';
import { scimProtectsMembership } from '#modules/teams/provisioning';
import type { TeamRole, TeamStanding } from '#modules/teams/service';

export type WorkspaceRole = 'owner' | 'admin';

export async function getWorkspaceRole(
  workspaceId: number,
  userId: string,
): Promise<WorkspaceRole | null> {
  const [row] = await db
    .select({ role: workspaceManager.role })
    .from(workspaceManager)
    .where(and(eq(workspaceManager.workspaceId, workspaceId), eq(workspaceManager.userId, userId)));
  return (row?.role as WorkspaceRole | undefined) ?? null;
}

// What the person's role in the workspace that holds the team grants there.
export async function workspaceGrant(
  teamId: number,
  userId: string,
  executor: DbExecutor = db,
): Promise<WorkspaceGrant | null> {
  const [row] = await executor
    .select({ role: workspaceManager.role })
    .from(team)
    .innerJoin(
      workspaceManager,
      and(eq(workspaceManager.workspaceId, team.workspaceId), eq(workspaceManager.userId, userId)),
    )
    .where(eq(team.id, teamId));
  return row ? workspaceRoleGrant(row.role) : null;
}

// What the person's rank in the project's team and their role in its workspace grant there.
export async function projectGrant(
  projectId: number,
  userId: string,
): Promise<ProjectGrant | null> {
  const [row] = await db
    .select({ rank: teamMember.role, role: workspaceManager.role })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .leftJoin(teamMember, and(eq(teamMember.teamId, team.id), eq(teamMember.userId, userId)))
    .leftJoin(
      workspaceManager,
      and(eq(workspaceManager.workspaceId, team.workspaceId), eq(workspaceManager.userId, userId)),
    )
    .where(eq(project.id, projectId));
  if (!row) return null;
  return projectGrantOf(
    row.rank as TeamStanding | null,
    row.role ? workspaceRoleGrant(row.role) : null,
  );
}

// Every team the person reaches through a workspace role, with what the role grants.
export async function workspaceGrants(userId: string): Promise<Map<number, WorkspaceGrant>> {
  const rows = await db
    .select({ teamId: team.id, role: workspaceManager.role })
    .from(workspaceManager)
    .innerJoin(team, eq(team.workspaceId, workspaceManager.workspaceId))
    .where(eq(workspaceManager.userId, userId));
  const out = new Map<number, WorkspaceGrant>();
  for (const row of rows) {
    const grant = workspaceRoleGrant(row.role);
    if (grant) out.set(row.teamId, grant);
  }
  return out;
}

// Every team whose projects the person reaches without a membership of them, with what
// they hold there.
export async function projectGrants(userId: string): Promise<Map<number, ProjectGrant>> {
  const [ranks, grants] = await Promise.all([
    db
      .select({ teamId: teamMember.teamId, rank: teamMember.role })
      .from(teamMember)
      .where(and(eq(teamMember.userId, userId), inArray(teamMember.role, ['owner', 'manager']))),
    workspaceGrants(userId),
  ]);
  const rankOf = new Map(ranks.map((row) => [row.teamId, row.rank as TeamStanding]));
  const out = new Map<number, ProjectGrant>();
  for (const teamId of new Set([...rankOf.keys(), ...grants.keys()])) {
    const granted = projectGrantOf(rankOf.get(teamId) ?? null, grants.get(teamId) ?? null);
    if (granted) out.set(teamId, granted);
  }
  return out;
}

export interface WorkspaceStanding {
  workspaceId: number;
  role: WorkspaceRole;
  userId: string;
}

// Somebody who does not manage the workspace gets the same 404 as for an unknown one, and
// its managers 403 WORKSPACE_LOCKED while it is locked.
export async function requireWorkspaceManager(
  workspaceId: number,
  user: AuthUser | undefined | null,
): Promise<WorkspaceStanding> {
  const current = requireUser(user);
  const role = await getWorkspaceRole(workspaceId, current.id);
  if (!role) throw new HttpError(404, 'Workspace not found');
  await assertWorkspaceOpen(workspaceId);
  return { workspaceId, role, userId: current.id };
}

export const TEAM_CREATION = ['owner', 'managers', 'members'] as const;
export type TeamCreation = (typeof TEAM_CREATION)[number];

// Who may create a team in the workspace, by its setting: the owner always, its admins
// when it lets managers, and anyone in one of its teams when it lets members. A role of
// null is taken to be somebody in one of its teams.
function mayCreateTeam(role: WorkspaceRole | null, teamCreation: string | undefined): boolean {
  return (
    role === 'owner' ||
    (role === 'admin' && teamCreation === 'managers') ||
    teamCreation === 'members'
  );
}

export async function assertMayCreateTeam(workspaceId: number, userId: string): Promise<void> {
  const [row] = await db
    .select({ teamCreation: workspace.teamCreation })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  const role = await getWorkspaceRole(workspaceId, userId);
  const allowed =
    mayCreateTeam(role, row?.teamCreation) &&
    (role !== null || (await inWorkspaceTeam(workspaceId, userId)));
  if (!allowed) throw new HttpError(403, 'You may not create a team in this workspace');
  await assertWorkspaceOpen(workspaceId);
}

// Whether the workspace is one of those the person sees (listWorkspaces).
export async function seesWorkspace(workspaceId: number, userId: string): Promise<boolean> {
  return (
    (await getWorkspaceRole(workspaceId, userId)) !== null || inWorkspaceTeam(workspaceId, userId)
  );
}

async function inWorkspaceTeam(workspaceId: number, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, userId), workspacePeople(workspaceId)));
  return row !== undefined;
}

// The workspaces a person sees: those they manage and those holding a team of theirs.
export async function listWorkspaces(userId: string) {
  const rows = await db
    .select({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      previousSlug: workspace.previousSlug,
      color: workspace.color,
      image: workspace.image,
      teamCreation: workspace.teamCreation,
      role: workspaceManager.role,
    })
    .from(workspace)
    .leftJoin(
      workspaceManager,
      and(eq(workspaceManager.workspaceId, workspace.id), eq(workspaceManager.userId, userId)),
    )
    .where(
      or(
        eq(workspaceManager.userId, userId),
        inArray(
          workspace.id,
          db
            .select({ id: team.workspaceId })
            .from(team)
            .innerJoin(teamMember, eq(teamMember.teamId, team.id))
            .where(eq(teamMember.userId, userId)),
        ),
      ),
    )
    .orderBy(asc(workspace.name), asc(workspace.id));
  const locked = await lockedWorkspaceIds();
  return rows.map(({ teamCreation, ...row }) => {
    const role = row.role as WorkspaceRole | null;
    const isLocked = locked.has(row.id);
    return {
      ...row,
      role,
      canCreateTeam: !isLocked && mayCreateTeam(role, teamCreation),
      locked: isLocked,
    };
  });
}

export async function getWorkspace(workspaceId: number, role: WorkspaceRole) {
  const [row] = await db
    .select({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      previousSlug: workspace.previousSlug,
      managerCount: db.$count(workspaceManager, eq(workspaceManager.workspaceId, workspace.id)),
      color: workspace.color,
      image: workspace.image,
      teamCreation: workspace.teamCreation,
      joinRequestResponders: workspace.joinRequestResponders,
      maxConcurrentRuns: workspace.maxConcurrentRuns,
      sharingEnabled: workspace.sharingEnabled,
      sharingTeamsOnly: workspace.sharingTeamsOnly,
      pageCount: db.$count(projectDocument, docsPageOf(workspaceId)),
      privatePageCount: db.$count(
        projectDocument,
        and(docsPageOf(workspaceId), eq(projectDocument.isPrivate, true)),
      ),
    })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  if (!row) throw new HttpError(404, 'Workspace not found');
  const [{ enabled: sharingAvailable }, sharingTeams] = await Promise.all([
    getSharingSettings(),
    db
      .select({ id: team.id, name: team.name, selected: team.sharingSelected })
      .from(team)
      .where(eq(team.workspaceId, workspaceId))
      .orderBy(asc(team.name), asc(team.id)),
  ]);
  return {
    ...row,
    teamCreation: row.teamCreation as TeamCreation,
    joinRequestResponders: row.joinRequestResponders as JoinRequestResponders,
    maxConcurrentRunsCap: await runLimitCap(workspaceId),
    sharingAvailable,
    sharingTeams,
    role,
    deletion: await workspaceDeletion(workspaceId),
  };
}

// The highest run limit its owner may set: the instance's, or the provider's where that
// is lower. 0 when neither sets one.
async function runLimitCap(workspaceId: number): Promise<number> {
  const [settings, limits] = await Promise.all([getAgentSettings(), getLimits(workspaceId)]);
  return tightestLimit(settings.maxConcurrentRuns, limits.maxConcurrentRuns);
}

// Whether a project's public links work and a new one may be made: the instance allows
// them, its workspace is open and allows them, and the workspace has chosen its team where
// it limits them to chosen teams.
export async function projectSharingEnabled(projectId: number): Promise<boolean> {
  if (!(await getSharingSettings()).enabled) return false;
  const [row] = await db
    .select({
      workspaceId: workspace.id,
      enabled: workspace.sharingEnabled,
      teamsOnly: workspace.sharingTeamsOnly,
      selected: team.sharingSelected,
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(workspace, eq(workspace.id, team.workspaceId))
    .where(eq(project.id, projectId));
  return row ? sharingAllowed(row, await lockedWorkspaceIds()) : false;
}

// Whether a page of a team, or of the workspace, may have a public link: by the same rules as a
// project of that team. The workspace's own pages belong to no team, so a workspace that lets
// only chosen teams share keeps them closed.
export async function spaceSharingEnabled(
  workspaceId: number,
  teamId: number | null,
): Promise<boolean> {
  if (!(await getSharingSettings()).enabled) return false;
  const [row] = await db
    .select({
      workspaceId: workspace.id,
      enabled: workspace.sharingEnabled,
      teamsOnly: workspace.sharingTeamsOnly,
    })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  if (!row) return false;
  let selected = false;
  if (teamId !== null) {
    const [owner] = await db
      .select({ selected: team.sharingSelected })
      .from(team)
      .where(and(eq(team.id, teamId), eq(team.workspaceId, workspaceId)));
    if (!owner) return false;
    selected = owner.selected;
  }
  return sharingAllowed({ ...row, selected }, await lockedWorkspaceIds());
}

// The workspace and team side of projectSharingEnabled, for a caller that read the row and the
// instance setting itself.
export function sharingAllowed(
  row: { workspaceId: number; enabled: boolean; teamsOnly: boolean; selected: boolean },
  locked: Set<number>,
): boolean {
  return !locked.has(row.workspaceId) && row.enabled && (!row.teamsOnly || row.selected);
}

// A page of the workspace's own Docs or of a team's, outside the projects.
function docsPageOf(workspaceId: number) {
  return and(eq(projectDocument.workspaceId, workspaceId), isNull(projectDocument.projectId))!;
}

// Whether the workspace has an initiative, or a team of it a project or an AI agent: the work
// its owner deletes before the workspace. Its Docs pages go with it.
async function holdsTeamWork(workspaceId: number, executor: DbExecutor = db): Promise<boolean> {
  const [anyInitiative] = await executor
    .select({ id: initiative.id })
    .from(initiative)
    .where(eq(initiative.workspaceId, workspaceId))
    .limit(1);
  if (anyInitiative) return true;
  const [row] = await executor
    .select({ id: team.id })
    .from(team)
    .where(
      and(
        eq(team.workspaceId, workspaceId),
        or(
          exists(
            executor
              .select({ n: sql`1` })
              .from(project)
              .where(eq(project.teamId, team.id)),
          ),
          exists(
            executor
              .select({ n: sql`1` })
              .from(aiAgent)
              .where(eq(aiAgent.teamId, team.id)),
          ),
        ),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export type WorkspaceDeletion = 'allowed' | 'work';

// Whether the owner may delete the workspace, and if not, why: one with initiatives, or whose
// teams hold projects or AI agents, is kept until those are gone.
export async function workspaceDeletion(workspaceId: number): Promise<WorkspaceDeletion> {
  return (await holdsTeamWork(workspaceId)) ? 'work' : 'allowed';
}

// Its teams go with it; their people keep their accounts and their other teams. An owner
// left with no workspace gets a fresh personal one: the instance owner always, anyone
// else while personal workspaces are on.
export async function deleteWorkspace(workspaceId: number, ownerId: string): Promise<void> {
  if (!(await deleteWorkspaceIfEmpty(workspaceId, ownerId, 'owner'))) {
    throw new HttpError(
      409,
      'Delete the projects and AI agents of its teams and its initiatives first',
    );
  }
}

// Account deletion preserves a workspace with shared skills or Docs, which an explicit
// deletion by its owner removes.
export async function deleteWorkspaceIfEmpty(
  workspaceId: number,
  ownerId: string,
  cause: 'owner' | 'account',
): Promise<boolean> {
  const removed = await db.transaction(async (tx) => {
    // Take the same lock as page uploads before collecting the files to remove.
    await lockWorkspaceStorage(tx, workspaceId);
    await lockWorkspaceForDeletion(workspaceId, tx);
    if (await holdsTeamWork(workspaceId, tx)) return null;
    if (cause === 'account') {
      if (await tx.$count(agentSkill, eq(agentSkill.workspaceId, workspaceId))) return null;
      if (await tx.$count(projectDocument, eq(projectDocument.workspaceId, workspaceId)))
        return null;
    }
    const assets = await tx
      .select({ s3Key: documentAsset.s3Key })
      .from(documentAsset)
      .innerJoin(projectDocument, eq(projectDocument.id, documentAsset.documentId))
      .where(eq(projectDocument.workspaceId, workspaceId));
    const skillKeys = await workspaceSkillObjectKeys(workspaceId, tx);
    const avatars = await workspaceAvatars(workspaceId, tx);
    await tx.delete(workspace).where(eq(workspace.id, workspaceId));
    return { keys: [...skillKeys, ...assets.map((asset) => asset.s3Key)], avatars };
  });
  if (!removed) return false;
  await deleteObjects(removed.keys);
  await deleteUnusedAvatars(removed.avatars);
  forgetPersonalWorkspace(ownerId);
  forgetWorkspaceLocks();
  return true;
}

// Foreign key checks take a key share lock on the workspace for new teams and initiatives,
// and on a team for projects and agents. Lock both levels in order, then check for work in
// a fresh statement so we also see inserts that committed while we waited.
async function lockWorkspaceForDeletion(workspaceId: number, tx: DbExecutor): Promise<void> {
  await tx
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .for('update');
  await tx
    .select({ id: team.id })
    .from(team)
    .where(eq(team.workspaceId, workspaceId))
    .orderBy(asc(team.id))
    .for('update');
}

// The avatars of the workspace and of its teams, read before a delete removes their rows.
async function workspaceAvatars(
  workspaceId: number,
  executor: DbExecutor,
): Promise<(string | null)[]> {
  const rows = await executor
    .select({ own: workspace.image, team: team.image })
    .from(workspace)
    .leftJoin(team, eq(team.workspaceId, workspace.id))
    .where(eq(workspace.id, workspaceId));
  return rows.flatMap((row) => [row.own, row.team]);
}

async function workspaceImage(workspaceId: number): Promise<string | null> {
  const [row] = await db
    .select({ image: workspace.image })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  return row?.image ?? null;
}

async function setWorkspaceImage(workspaceId: number, image: string | null): Promise<void> {
  await db.update(workspace).set({ image }).where(eq(workspace.id, workspaceId));
}

export async function replaceWorkspaceAvatar(workspaceId: number, file: unknown): Promise<string> {
  return uploadAvatarImage(await workspaceImage(workspaceId), file, (image) =>
    setWorkspaceImage(workspaceId, image),
  );
}

export async function clearWorkspaceAvatar(workspaceId: number): Promise<void> {
  await removeAvatarImage(await workspaceImage(workspaceId), (image) =>
    setWorkspaceImage(workspaceId, image),
  );
}

// A manager renames and recolours it and turns sharing on or off; its slug, who creates
// teams, who answers requests to join, how many agents run at once and which teams may share
// are the owner's to decide, so an admin cannot let themselves create teams. Sharing has
// nothing to set while the instance has it off.
export async function updateWorkspace(
  workspaceId: number,
  role: WorkspaceRole,
  patch: {
    name?: string;
    slug?: string;
    color?: string | null;
    teamCreation?: TeamCreation;
    maxConcurrentRuns?: number;
    sharingEnabled?: boolean;
    sharingTeamsOnly?: boolean;
    sharingTeamIds?: number[];
    joinRequestResponders?: JoinRequestResponders;
    joinRequestResponderIds?: string[];
  },
): Promise<void> {
  const { sharingTeamIds, joinRequestResponderIds, ...columns } = patch;
  if (patch.teamCreation !== undefined && role !== 'owner') {
    throw new HttpError(403, 'Only the workspace owner decides who creates teams');
  }
  const setsResponders =
    patch.joinRequestResponders !== undefined || joinRequestResponderIds !== undefined;
  if (setsResponders && role !== 'owner') {
    throw new HttpError(403, 'Only the workspace owner decides who answers requests to join');
  }
  if (joinRequestResponderIds) await assertManagers(workspaceId, joinRequestResponderIds);
  if (patch.slug !== undefined) {
    if (role !== 'owner') throw new HttpError(403, 'Only the workspace owner changes its slug');
    await assertSlugFree(patch.slug, workspaceId);
  }
  if (patch.maxConcurrentRuns !== undefined) {
    if (role !== 'owner') {
      throw new HttpError(403, 'Only the workspace owner sets how many agents run at once');
    }
    const cap = await runLimitCap(workspaceId);
    if (cap > 0 && patch.maxConcurrentRuns > cap) {
      throw new HttpError(400, `This workspace may run at most ${cap} agents at once`);
    }
  }
  const choosesTeams = patch.sharingTeamsOnly !== undefined || sharingTeamIds !== undefined;
  if (choosesTeams && role !== 'owner') {
    throw new HttpError(403, 'Only the workspace owner chooses which teams may share');
  }
  if (
    (choosesTeams || patch.sharingEnabled !== undefined) &&
    !(await getSharingSettings()).enabled
  ) {
    throw new HttpError(403, 'Sharing is turned off for this instance');
  }
  if (sharingTeamIds) await assertTeamsOfWorkspace(workspaceId, sharingTeamIds);
  await withSlugConflict(() =>
    db.transaction(async (tx) => {
      if (columns.slug !== undefined) await releaseSlug(tx, columns.slug);
      if (Object.keys(columns).length > 0) {
        await tx
          .update(workspace)
          .set({
            ...columns,
            ...(columns.slug !== undefined && {
              previousSlug: previousSlugAfter(workspace, columns.slug),
            }),
          })
          .where(eq(workspace.id, workspaceId));
      }
      if (joinRequestResponderIds) {
        await tx
          .update(workspaceManager)
          .set({ answersJoinRequests: inArray(workspaceManager.userId, joinRequestResponderIds) })
          .where(eq(workspaceManager.workspaceId, workspaceId));
      }
      if (sharingTeamIds) {
        await tx
          .update(team)
          .set({ sharingSelected: inArray(team.id, sharingTeamIds) })
          .where(eq(team.workspaceId, workspaceId));
      }
    }),
  );
  if (setsResponders) await notifyPendingJoinRequests(workspaceId);
}

async function assertManagers(workspaceId: number, userIds: string[]): Promise<void> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return;
  const found = await db.$count(
    workspaceManager,
    and(eq(workspaceManager.workspaceId, workspaceId), inArray(workspaceManager.userId, ids)),
  );
  if (found !== ids.length) {
    throw new HttpError(
      400,
      'Only the owner and managers of the workspace answer requests to join',
    );
  }
}

async function assertSlugFree(slug: string, workspaceId: number): Promise<void> {
  if (isReservedSlug(slug)) {
    throw new HttpError(400, `'${slug}' is reserved and cannot be a workspace slug`);
  }
  if (await slugTaken(db, slug, { workspaceId })) {
    throw new HttpError(409, 'Another team or workspace already uses this slug');
  }
}

// The slug and the previous slug are the only unique columns of team and of workspace, so a
// unique violation on either names a slug.
export async function withSlugConflict<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (pgErrorCode(err) === '23505')
      throw new HttpError(409, 'Another team or workspace already uses this slug');
    throw err;
  }
}

async function assertTeamsOfWorkspace(workspaceId: number, teamIds: number[]): Promise<void> {
  const ids = [...new Set(teamIds)];
  const rows = await db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.workspaceId, workspaceId), inArray(team.id, ids)));
  if (rows.length !== ids.length) throw new HttpError(400, 'A team is not in this workspace');
}

export async function listManagers(workspaceId: number) {
  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: workspaceManager.role,
      answersJoinRequests: workspaceManager.answersJoinRequests,
    })
    .from(workspaceManager)
    .innerJoin(user, eq(user.id, workspaceManager.userId))
    .where(eq(workspaceManager.workspaceId, workspaceId))
    .orderBy(sql`${workspaceManager.role} = 'owner' desc`, asc(user.name));
  return rows.map((row) => ({ ...row, role: row.role as WorkspaceRole }));
}

// People in a team of the workspace, the only ones who may be made its admin. An
// agent's bot user is in a team but is not a person.
function workspacePeople(workspaceId: number): SQL {
  return sql`${user.id} in (${db
    .select({ id: teamMember.userId })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(and(eq(team.workspaceId, workspaceId), ne(teamMember.role, 'agent')))})`;
}

const CANDIDATE_LIMIT = 20;

// The people of the workspace: those in one of its teams, and its owner and admins.
function inWorkspace(workspaceId: number) {
  return or(
    workspacePeople(workspaceId),
    inArray(
      user.id,
      db
        .select({ id: workspaceManager.userId })
        .from(workspaceManager)
        .where(eq(workspaceManager.workspaceId, workspaceId)),
    ),
  );
}

export function activeWorkspacePerson(workspaceId: number) {
  return and(
    inWorkspace(workspaceId),
    sql`${user.active} IS DISTINCT FROM false`,
    notExists(db.select({ id: aiAgent.id }).from(aiAgent).where(eq(aiAgent.userId, user.id))),
  );
}

export async function listWorkspaceMembers(
  { workspaceId, role, userId: viewerId }: WorkspaceStanding,
  options: { limit: number; offset: number; search?: string },
) {
  const term = options.search?.trim();
  const where = and(
    activeWorkspacePerson(workspaceId),
    term
      ? or(ilike(user.name, likePattern(term)), ilike(user.email, likePattern(term)))
      : undefined,
  );
  const [people, total] = await Promise.all([
    db
      .select({ userId: user.id, name: user.name, email: user.email, image: user.image })
      .from(user)
      .where(where)
      .orderBy(user.name, user.id)
      .limit(options.limit)
      .offset(options.offset),
    db.$count(user, where),
  ]);

  // Only an effective team owner may remove a membership. Do not expose the
  // presence of a managed project grant to admins who only own other teams.
  const ownsTeam =
    workspaceRoleGrant(role) === 'owner'
      ? undefined
      : inArray(
          team.id,
          db
            .select({ id: teamMember.teamId })
            .from(teamMember)
            .where(and(eq(teamMember.userId, viewerId), eq(teamMember.role, 'owner'))),
        );
  const memberships = await db
    .select({
      userId: teamMember.userId,
      teamId: team.id,
      scimProtected: and(ownsTeam, scimProtectsMembership(db))!.mapWith(Boolean),
      role: teamMember.role,
      source: teamMember.source,
      joinedAt: teamMember.createdAt,
    })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(
      and(
        eq(team.workspaceId, workspaceId),
        inArray(
          teamMember.userId,
          people.map((p) => p.userId),
        ),
        ne(teamMember.role, 'agent'),
      ),
    )
    .orderBy(team.name, team.id);

  const byUser = new Map<
    string,
    {
      teamId: number;
      role: TeamRole;
      source: MemberSource;
      scimProtected: boolean;
      joinedAt: string;
    }[]
  >();
  for (const { userId, teamId, role, source, scimProtected, joinedAt } of memberships) {
    const teams = byUser.get(userId) ?? [];
    teams.push({
      teamId,
      role: role as TeamRole,
      source: source as MemberSource,
      scimProtected,
      joinedAt: iso(joinedAt),
    });
    byUser.set(userId, teams);
  }
  return { items: people.map((p) => ({ ...p, teams: byUser.get(p.userId) ?? [] })), total };
}

// Keep deactivated accounts in filters so people can still find what they own.
export async function listWorkspacePeople(workspaceId: number, search?: string) {
  const term = search?.trim();
  return db
    .select({
      userId: user.id,
      name: user.name,
      image: user.image,
      active: sql<boolean>`${user.active} is not false`,
    })
    .from(user)
    .where(
      and(
        inWorkspace(workspaceId),
        // By name alone: anyone who reads initiatives lists these people, and their emails
        // are not shown to them.
        term ? ilike(user.name, likePattern(term)) : undefined,
      ),
    )
    .orderBy(asc(user.name));
}

export async function listManagerCandidates(workspaceId: number, search?: string) {
  const term = search?.trim();
  return db
    .select({ userId: user.id, name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(
      and(
        workspacePeople(workspaceId),
        notExists(
          db
            .select({ one: sql`1` })
            .from(workspaceManager)
            .where(
              and(
                eq(workspaceManager.workspaceId, workspaceId),
                eq(workspaceManager.userId, user.id),
              ),
            ),
        ),
        term ? or(ilike(user.name, `%${term}%`), ilike(user.email, `%${term}%`)) : undefined,
      ),
    )
    .orderBy(asc(user.name))
    .limit(CANDIDATE_LIMIT);
}

export async function addAdmin(workspaceId: number, userId: string): Promise<void> {
  const [person] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, userId), workspacePeople(workspaceId)));
  if (!person) throw new HttpError(404, 'This person is not in a team of the workspace');
  const inserted = await db
    .insert(workspaceManager)
    .values({ workspaceId, userId, role: 'admin' })
    .onConflictDoNothing()
    .returning({ userId: workspaceManager.userId });
  if (inserted.length === 0) throw new HttpError(409, 'This person already manages the workspace');
  await notifyPendingJoinRequests(workspaceId);
}

export async function removeAdmin(workspaceId: number, userId: string): Promise<void> {
  const role = await getWorkspaceRole(workspaceId, userId);
  if (!role) throw new HttpError(404, 'Manager not found');
  if (role === 'owner') throw new HttpError(409, 'The workspace owner cannot be removed');
  // By the role again: the admin may have become the owner since it was read.
  const removed = await db
    .delete(workspaceManager)
    .where(
      and(
        eq(workspaceManager.workspaceId, workspaceId),
        eq(workspaceManager.userId, userId),
        eq(workspaceManager.role, 'admin'),
      ),
    )
    .returning({ userId: workspaceManager.userId });
  if (removed.length === 0) throw new HttpError(409, 'This person is no longer an admin');
  // The owner answers again once the last one chosen is gone.
  await notifyPendingJoinRequests(workspaceId);
}
