import {
  agentSkill,
  agentTool,
  aiAgent,
  db,
  documentAsset,
  insertOwnedTeam,
  lockWorkspaceStorage,
  isReservedSlug,
  previousSlugAfter,
  releaseSlug,
  slugTaken,
  teamWorkspaceId,
  integrationCredential,
  issue,
  issueActivity,
  project,
  projectColumn,
  projectDocument,
  projectDocumentMember,
  projectMember,
  team,
  teamInvite,
  teamMember,
  teamNotificationSetting,
  teamRole,
  user,
  workspace,
  workspaceManager,
  type DbExecutor,
} from '@repo/db';
import { and, desc, eq, exists, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { HttpError, iso } from '#shared/lib';
import { projectRefSql, teamRef } from './ref';
import { getLimits } from '#shared/limits';
import { forgetWorkspaceLocks, lockedWorkspaceIds } from '#shared/workspace-locks';
import {
  fullPermissions,
  hasPermission,
  type PermissionAction,
  type PermissionResource,
  type Permissions,
} from '#shared/permissions';
import {
  dropShares,
  getMemberContext,
  getMembership,
  getMembershipSource,
  getTeamPermissions,
  listMembersPage,
  matchesFilters,
  type MemberFilters,
  type MemberRole,
  type MemberSource,
} from '#modules/members/service';
import { getStats, type StatsDto } from '#modules/analytics/service';
import { teamSkillObjectKeys } from '#modules/agents/skills/service';
import {
  deleteUnusedAvatars,
  removeAvatarImage,
  uploadAvatarImage,
} from '#modules/avatars/service';
import { deleteObjects } from '@repo/storage';
import {
  activeWorkspacePerson,
  assertMayCreateTeam,
  projectGrant,
  workspaceGrant,
  workspaceGrants,
  getWorkspaceRole,
  workspaceAvatars,
  workspaceHoldsWork,
  withSlugConflict,
} from '#modules/workspaces/service';
import {
  mergePermissions,
  projectAccess,
  teamAccess,
  type AccessVia,
  type TeamAccessVia,
} from '#shared/workspace-roles';

// The rank a person holds in a team.
export type TeamRole = 'owner' | 'manager' | 'member';

// What a team_member row can say. An agent's bot user belongs to the team and appears
// in its member list, but its standing grants nothing: what it may do is the team role
// on its ai_agent row.
export type TeamStanding = TeamRole | 'agent';

// Owners and managers run the team, so they hold everything it can grant. Everyone
// else — a member, and an agent — holds what their project roles in it grant.
export function runsTeam(standing: TeamStanding | null): boolean {
  return standing === 'owner' || standing === 'manager';
}

export interface TeamRow {
  id: number;
  workspaceId: number;
  workspaceSlug: string;
  name: string;
  slug: string | null;
  // The slug before the last change. Web paths with it lead to the current one.
  previousSlug: string | null;
  image: string | null;
  // How web URLs name the team: the slug, or the id while it has none.
  ref: string;
  // Whether the team is reachable over MCP at all. Off closes its own resources and
  // every project it owns, whichever projects it covers.
  mcpEnabled: boolean;
  // Whether the team plans in team cycles instead of cycles of each project.
  teamCycles: boolean;
  // Whether the team still sends notifications through settings of its own instead of its
  // workspace's.
  ownNotificationSettings: boolean;
  // The caller's standing in the team, not a property of the team itself. An agent
  // reading its own team is 'agent', which runs nothing.
  role: TeamStanding;
  // 'workspace' when the caller is not in the team and reaches it through their role
  // in its workspace. Their source and joinedAt are then the team's defaults.
  via: TeamAccessVia;
  // How the caller's own membership came about. 'scim' is the identity provider's, and
  // is left there rather than here.
  source: MemberSource;
  joinedAt: string;
  projectCount: number;
  memberCount: number;
  // How many of those members are owners: the last one cannot leave.
  ownerCount: number;
  // The roles the team's projects assign from, the integration credentials they run
  // on, the agents that work in them, and the skills and tools those agents use.
  // Counted here so the page shows them beside the section without opening it.
  roleCount: number;
  integrationCount: number;
  agentCount: number;
  skillCount: number;
  toolCount: number;
  // Pages of the team's own Docs, outside its projects. Only the team's owners see the counts,
  // which say what deleting the team takes; anyone else gets 0.
  pageCount: number;
  privatePageCount: number;
  createdAt: string;
}

// One member of a team, as the team detail lists them: a person, or the bot user of
// one of the team's agents. An agent carries the id and handle it is addressed by; its
// standing in the team is 'agent', and what it may do is the role each of its project
// memberships carries.
export interface TeamMemberRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: TeamStanding;
  source: MemberSource;
  agentId: number | null;
  username: string | null;
  joinedAt: string;
}

// A project the team owns. `isMember` is whether the caller has a membership of it; whoever
// runs the team opens it without one.
export interface TeamProjectRow {
  id: number;
  key: string;
  ref: string;
  name: string;
  description: string;
  // Whether the team's MCP reach covers this project. Only counts while the team's
  // own switch is on.
  mcpEnabled: boolean;
  memberCount: number;
  owners: { userId: string; name: string; image: string | null }[];
  isMember: boolean;
  archivedAt: string | null;
  createdAt: string;
}

// One page of the team's projects, with how many the caller reads in all.
export interface TeamProjectPage {
  items: TeamProjectRow[];
  total: number;
}

// A project as a picker reads it, plus the MCP reach the team's switches set.
export interface TeamProjectOption {
  id: number;
  key: string;
  ref: string;
  name: string;
  mcpEnabled: boolean;
}

export interface TeamMemberProject {
  id: number;
  key: string;
  ref: string;
  name: string;
  archivedAt: string | null;
  membership: {
    role: MemberRole;
    roleId: number | null;
    roleName: string | null;
    source: MemberSource;
    isLastOwner: boolean;
  } | null;
}

// One member of a project the team owns. The access their membership resolves to is
// not carried here: it is the matrix of the role they hold, which the reader already
// has from the team's roles.
export interface TeamProjectMemberRow {
  userId: string;
  name: string;
  email: string;
  // The handle they are mentioned by, @username. An agent's bot user carries the
  // agent's handle.
  username: string | null;
  image: string | null;
  isAgent: boolean;
  role: MemberRole;
  roleId: number | null;
  roleName: string | null;
  // What the member does in the project, and which path their membership came from —
  // both needed by the panel, which edits the membership from there.
  description: string;
  source: MemberSource;
  timezone: string;
  joinedAt: string;
}

// One project of the team, opened: how it is doing, and where the reader stands in
// it. Its members are a page of their own, so a project with many of them is not
// loaded whole.
export interface TeamProjectDetail {
  // The most recent entry in the project's issue feed, or null when nothing has
  // happened in it yet. Both are null for a reader without work items.
  lastActivityAt: string | null;
  stats: StatsDto | null;
  // The reader's access to this project, which decides what they may do with its members.
  viewer: {
    role: MemberRole;
    via: AccessVia;
    source: MemberSource;
    permissions: Permissions;
  };
}

// One page of the team's members, with how many match the search.
export interface TeamMemberPage {
  items: TeamMemberRow[];
  total: number;
}

// One page of a project's members, with how many match the search.
export interface TeamProjectMemberPage {
  items: TeamProjectMemberRow[];
  total: number;
}

export interface TeamDetail extends TeamRow {
  // What the caller may do with the resources the team holds for all its projects.
  // Owners and managers run the team, so they get the full matrix; a member gets the
  // permissions of their project roles in it, merged.
  permissions: Permissions;
  // The people who run the team, owners first. Bounded by the standing they hold, so
  // it comes with the team rather than out of the paged member list.
  leads: TeamLeadRow[];
}

export interface TeamLeadRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: 'owner' | 'manager';
}

// The caller's teams as DTOs, optionally narrowed to one: the teams they are in and
// the ones their role in a workspace reaches (workspace-roles.ts).
async function loadTeamRows(userId: string, teamId?: number): Promise<TeamRow[]> {
  const grants = await workspaceGrants(userId);
  const grantedTeams = [...grants.keys()];
  const rows = await db
    .select({
      id: team.id,
      workspaceId: team.workspaceId,
      workspaceSlug: workspace.slug,
      name: team.name,
      slug: team.slug,
      previousSlug: team.previousSlug,
      image: team.image,
      mcpEnabled: team.mcpEnabled,
      teamCycles: team.teamCycles,
      ownNotificationSettings: isNotNull(teamNotificationSetting.teamId).mapWith(Boolean),
      role: teamMember.role,
      source: teamMember.source,
      joinedAt: teamMember.createdAt,
      createdAt: team.createdAt,
    })
    .from(team)
    .innerJoin(workspace, eq(workspace.id, team.workspaceId))
    .leftJoin(teamMember, and(eq(teamMember.teamId, team.id), eq(teamMember.userId, userId)))
    .leftJoin(teamNotificationSetting, eq(teamNotificationSetting.teamId, team.id))
    .where(
      and(
        or(
          isNotNull(teamMember.userId),
          grantedTeams.length > 0 ? inArray(team.id, grantedTeams) : undefined,
        ),
        teamId === undefined ? undefined : eq(team.id, teamId),
      ),
    )
    .orderBy(team.id);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [
    projectCounts,
    memberCounts,
    roleCounts,
    integrationCounts,
    agentCounts,
    skillCounts,
    toolCounts,
    pageCounts,
  ] = await Promise.all([
    db
      .select({
        teamId: project.teamId,
        count: sql<number>`count(*)::int`,
        joined: sql<number>`count(${projectMember.userId})::int`,
      })
      .from(project)
      .leftJoin(
        projectMember,
        and(eq(projectMember.projectId, project.id), eq(projectMember.userId, userId)),
      )
      .where(inArray(project.teamId, ids))
      .groupBy(project.teamId),
    db
      .select({
        teamId: teamMember.teamId,
        count: sql<number>`count(*)::int`,
        owners: sql<number>`count(*) filter (where ${teamMember.role} = 'owner')::int`,
      })
      .from(teamMember)
      .where(inArray(teamMember.teamId, ids))
      .groupBy(teamMember.teamId),
    db
      .select({ teamId: teamRole.teamId, count: sql<number>`count(*)::int` })
      .from(teamRole)
      .where(inArray(teamRole.teamId, ids))
      .groupBy(teamRole.teamId),
    db
      .select({ teamId: integrationCredential.teamId, count: sql<number>`count(*)::int` })
      .from(integrationCredential)
      .where(inArray(integrationCredential.teamId, ids))
      .groupBy(integrationCredential.teamId),
    db
      .select({ teamId: aiAgent.teamId, count: sql<number>`count(*)::int` })
      .from(aiAgent)
      .where(inArray(aiAgent.teamId, ids))
      .groupBy(aiAgent.teamId),
    db
      .select({ teamId: agentSkill.teamId, count: sql<number>`count(*)::int` })
      .from(agentSkill)
      .where(inArray(agentSkill.teamId, ids))
      .groupBy(agentSkill.teamId),
    db
      .select({ teamId: agentTool.teamId, count: sql<number>`count(*)::int` })
      .from(agentTool)
      .where(inArray(agentTool.teamId, ids))
      .groupBy(agentTool.teamId),
    db
      .select({
        teamId: projectDocument.teamId,
        count: sql<number>`count(*)::int`,
        private: sql<number>`count(*) filter (where ${projectDocument.isPrivate})::int`,
      })
      .from(projectDocument)
      .where(and(inArray(projectDocument.teamId, ids), isNull(projectDocument.projectId)))
      .groupBy(projectDocument.teamId),
  ]);
  const projects = new Map(projectCounts.map((r) => [r.teamId, r]));
  const members = new Map(memberCounts.map((r) => [r.teamId, r]));
  const roles = new Map(roleCounts.map((r) => [r.teamId, r.count]));
  const integrations = new Map(integrationCounts.map((r) => [r.teamId, r.count]));
  const agents = new Map(agentCounts.map((r) => [r.teamId, r.count]));
  const skills = new Map(skillCounts.map((r) => [r.teamId, r.count]));
  const tools = new Map(toolCounts.map((r) => [r.teamId, r.count]));
  const pages = new Map(pageCounts.map((r) => [r.teamId, r]));

  return rows.map((row) => {
    const grant = grants.get(row.id) ?? null;
    const access = teamAccess(row.role as TeamStanding | null, grant)!;
    const standing = access.role;
    const projectCount = projects.get(row.id);
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      workspaceSlug: row.workspaceSlug,
      name: row.name,
      slug: row.slug,
      previousSlug: row.previousSlug,
      image: row.image,
      ref: teamRef(row),
      mcpEnabled: row.mcpEnabled,
      teamCycles: row.teamCycles,
      ownNotificationSettings: row.ownNotificationSettings,
      role: standing,
      via: access.via,
      source: (row.source as MemberSource | null) ?? 'invite',
      joinedAt: iso(row.joinedAt ?? row.createdAt),
      projectCount: (runsTeam(standing) || grant ? projectCount?.count : projectCount?.joined) ?? 0,
      memberCount: members.get(row.id)?.count ?? 0,
      ownerCount: members.get(row.id)?.owners ?? 0,
      roleCount: roles.get(row.id) ?? 0,
      integrationCount: integrations.get(row.id) ?? 0,
      agentCount: agents.get(row.id) ?? 0,
      skillCount: skills.get(row.id) ?? 0,
      toolCount: tools.get(row.id) ?? 0,
      pageCount: standing === 'owner' ? (pages.get(row.id)?.count ?? 0) : 0,
      privatePageCount: standing === 'owner' ? (pages.get(row.id)?.private ?? 0) : 0,
      createdAt: iso(row.createdAt),
    };
  });
}

// The teams the user belongs to. mcpOnly drops the ones with MCP switched off, so an
// MCP caller only sees the teams it can act in.
export async function listTeams(
  userId: string,
  opts: { mcpOnly?: boolean } = {},
): Promise<TeamRow[]> {
  const rows = await loadTeamRows(userId);
  return opts.mcpOnly ? rows.filter((row) => row.mcpEnabled) : rows;
}

// The team's MCP switch alone, for the guard that runs on every team-scoped MCP call.
export async function teamMcpEnabled(teamId: number): Promise<boolean> {
  const [row] = await db
    .select({ mcpEnabled: team.mcpEnabled })
    .from(team)
    .where(eq(team.id, teamId));
  return row?.mcpEnabled ?? false;
}

export async function getTeamProjectDefaults(
  teamId: number,
): Promise<{ defaultAgentIds: number[] }> {
  const [row] = await db
    .select({ defaultAgentIds: team.defaultAgentIds })
    .from(team)
    .where(eq(team.id, teamId));
  const ids = row?.defaultAgentIds ?? [];
  if (!ids.length) return { defaultAgentIds: [] };
  const agents = await db
    .select({ id: aiAgent.id })
    .from(aiAgent)
    .where(and(eq(aiAgent.teamId, teamId), inArray(aiAgent.id, ids)));
  const available = new Set(agents.map((agent) => agent.id));
  return { defaultAgentIds: ids.filter((id) => available.has(id)) };
}

export async function setTeamProjectDefaults(
  teamId: number,
  defaultAgentIds: number[],
): Promise<{ defaultAgentIds: number[] }> {
  const ids = [...new Set(defaultAgentIds)];
  if (ids.length) {
    const agents = await db
      .select({ id: aiAgent.id })
      .from(aiAgent)
      .where(and(eq(aiAgent.teamId, teamId), inArray(aiAgent.id, ids)));
    if (agents.length !== ids.length)
      throw new HttpError(400, 'Every default agent must belong to the team');
  }
  await db.update(team).set({ defaultAgentIds: ids }).where(eq(team.id, teamId));
  return { defaultAgentIds: ids };
}

// The team's MCP settings: the switch, and which of its projects it covers. Both are
// written from the team's MCP section — a project does not open itself.
export interface TeamMcpSettings {
  enabled: boolean;
  projects: { projectId: number; enabled: boolean }[];
}

async function getTeamMcp(teamId: number): Promise<TeamMcpSettings> {
  const [rows, projects] = await Promise.all([
    db.select({ mcpEnabled: team.mcpEnabled }).from(team).where(eq(team.id, teamId)),
    db
      .select({ projectId: project.id, enabled: project.mcpEnabled })
      .from(project)
      .where(eq(project.teamId, teamId))
      .orderBy(project.key),
  ]);
  return { enabled: rows[0]?.mcpEnabled ?? false, projects };
}

// Applies a patch to the team's MCP settings and returns the result. A project of
// another team is ignored rather than written, so an id from elsewhere changes
// nothing.
export async function setTeamMcp(
  teamId: number,
  patch: { enabled?: boolean; projects?: { projectId: number; enabled: boolean }[] },
): Promise<TeamMcpSettings> {
  if (patch.enabled !== undefined) {
    await db.update(team).set({ mcpEnabled: patch.enabled }).where(eq(team.id, teamId));
  }
  // Written as one statement per value rather than one per project, so a whole set
  // of checkboxes costs two.
  for (const enabled of [true, false]) {
    const ids = (patch.projects ?? []).filter((p) => p.enabled === enabled).map((p) => p.projectId);
    if (ids.length === 0) continue;
    await db
      .update(project)
      .set({ mcpEnabled: enabled })
      .where(and(eq(project.teamId, teamId), inArray(project.id, ids)));
  }
  return getTeamMcp(teamId);
}

export async function getTeamMembership(
  teamId: number,
  userId: string,
): Promise<TeamStanding | null> {
  const rows = await db
    .select({ role: teamMember.role })
    .from(teamMember)
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)));
  return rows[0] ? (rows[0].role as TeamStanding) : null;
}

// The team itself: the row the list carries, with what the caller may do with the
// resources it holds. Its members and its projects are read separately, one request
// per section of the page. Returns null when the caller is not a member of it.
export async function getTeam(teamId: number, userId: string): Promise<TeamDetail | null> {
  const [row] = await loadTeamRows(userId, teamId);
  if (!row) return null;

  const [permissions, leads] = await Promise.all([
    callerTeamPermissions(row, userId),
    listTeamLeads(teamId),
  ]);
  return { ...row, permissions, leads };
}

async function callerTeamPermissions(
  row: { id: number; role: TeamStanding },
  userId: string,
): Promise<Permissions> {
  if (runsTeam(row.role)) return fullPermissions();
  const [own, grant] = await Promise.all([
    getTeamPermissions(row.id, userId),
    workspaceGrant(row.id, userId),
  ]);
  return mergePermissions(own, grant === 'owner' ? null : grant);
}

// The teams outside locked workspaces where the caller holds the permission, for a picker
// that offers only those. Each team costs a read of the caller's roles in it, which is why
// the team list itself carries no permissions.
export async function teamIdsWithPermission(
  userId: string,
  resource: PermissionResource,
  action: PermissionAction,
  workspaceId?: number,
): Promise<number[]> {
  const [rows, locked] = await Promise.all([loadTeamRows(userId), lockedWorkspaceIds()]);
  const open = rows.filter(
    (row) =>
      !locked.has(row.workspaceId) &&
      (workspaceId === undefined || row.workspaceId === workspaceId),
  );
  const allowed = await Promise.all(
    open.map(async (row) =>
      hasPermission(await callerTeamPermissions(row, userId), resource, action),
    ),
  );
  return open.filter((_, i) => allowed[i]).map((row) => row.id);
}

// The owners and the managers of the team, owners first, then by name. Agents are left
// out: an agent's standing grants nothing, so it runs no team.
async function listTeamLeads(teamId: number): Promise<TeamLeadRow[]> {
  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: teamMember.role,
    })
    .from(teamMember)
    .innerJoin(user, eq(user.id, teamMember.userId))
    .leftJoin(aiAgent, eq(aiAgent.userId, teamMember.userId))
    .where(
      and(
        eq(teamMember.teamId, teamId),
        inArray(teamMember.role, ['owner', 'manager']),
        isNull(aiAgent.id),
      ),
    )
    .orderBy(desc(eq(teamMember.role, 'owner')), user.name);
  return rows.map((r) => ({ ...r, role: r.role as 'owner' | 'manager' }));
}

// One page of the team's members, people and agents alike, by name. The search and the
// window run in the database, so a team with many members is never loaded whole.
export async function listTeamMembers(
  teamId: number,
  options: MemberFilters & { limit: number; offset: number },
): Promise<TeamMemberPage> {
  const where = and(eq(teamMember.teamId, teamId), matchesFilters(options));
  const [rows, counted] = await Promise.all([
    db
      .select({
        userId: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        role: teamMember.role,
        source: teamMember.source,
        agentId: aiAgent.id,
        username: aiAgent.username,
        joinedAt: teamMember.createdAt,
      })
      .from(teamMember)
      .innerJoin(user, eq(user.id, teamMember.userId))
      .leftJoin(aiAgent, eq(aiAgent.userId, teamMember.userId))
      .where(where)
      .orderBy(user.name)
      .limit(options.limit)
      .offset(options.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(teamMember)
      .innerJoin(user, eq(user.id, teamMember.userId))
      .leftJoin(aiAgent, eq(aiAgent.userId, teamMember.userId))
      .where(where),
  ]);

  return {
    items: rows.map((m) => ({
      userId: m.userId,
      name: m.name,
      email: m.email,
      image: m.image,
      role: m.role as TeamStanding,
      source: m.source as MemberSource,
      agentId: m.agentId,
      username: m.username,
      joinedAt: iso(m.joinedAt),
    })),
    total: counted[0]?.count ?? 0,
  };
}

// The projects of the team a caller reads: owners, managers and anyone whose workspace
// role reaches the team see every one of them, everyone else only the ones they joined.
// The search matches the key or the name.
async function visibleTeamProjects(
  teamId: number,
  userId: string,
  standing: TeamStanding,
  search?: string,
) {
  const seesAll = runsTeam(standing) || (await workspaceGrant(teamId, userId)) !== null;
  const term = search?.trim();
  return and(
    eq(project.teamId, teamId),
    seesAll
      ? undefined
      : sql`exists (select 1 from ${projectMember} where ${projectMember.projectId} = ${project.id}
      and ${projectMember.userId} = ${userId})`,
    term ? or(ilike(project.key, `%${term}%`), ilike(project.name, `%${term}%`)) : undefined,
  );
}

// One page of the projects the team owns, with the caller's own access to each. The
// window runs in the database, so a team with many projects is never loaded whole;
// the owners are read for the page, not for every project.
export async function listTeamProjects(
  teamId: number,
  userId: string,
  standing: TeamStanding,
  options: { search?: string; limit: number; offset: number },
): Promise<TeamProjectPage> {
  const where = await visibleTeamProjects(teamId, userId, standing, options.search);
  const [projects, counted] = await Promise.all([
    db
      .select({
        id: project.id,
        key: project.key,
        ref: projectRefSql,
        name: project.name,
        description: project.description,
        mcpEnabled: project.mcpEnabled,
        archivedAt: project.archivedAt,
        createdAt: project.createdAt,
        memberCount: sql<number>`count(${projectMember.userId})::int`,
        isMember: sql<boolean>`bool_or(${projectMember.userId} = ${userId})`,
      })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .leftJoin(projectMember, eq(projectMember.projectId, project.id))
      .where(where)
      .groupBy(project.id, team.id)
      .orderBy(project.key)
      .limit(options.limit)
      .offset(options.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(project)
      .where(where),
  ]);

  const projectOwners = projects.length
    ? await db
        .select({
          projectId: projectMember.projectId,
          userId: user.id,
          name: user.name,
          image: user.image,
        })
        .from(projectMember)
        .innerJoin(user, eq(user.id, projectMember.userId))
        .where(
          and(
            inArray(
              projectMember.projectId,
              projects.map((p) => p.id),
            ),
            eq(projectMember.role, 'owner'),
          ),
        )
        .orderBy(user.name)
    : [];

  const ownersByProject = new Map<number, TeamProjectRow['owners']>();
  for (const o of projectOwners) {
    const owners = ownersByProject.get(o.projectId) ?? [];
    owners.push({ userId: o.userId, name: o.name, image: o.image });
    ownersByProject.set(o.projectId, owners);
  }

  return {
    items: projects.map((p) => ({
      id: p.id,
      key: p.key,
      ref: p.ref,
      name: p.name,
      description: p.description,
      mcpEnabled: p.mcpEnabled,
      memberCount: p.memberCount,
      owners: ownersByProject.get(p.id) ?? [],
      isMember: p.isMember ?? false,
      archivedAt: p.archivedAt ? iso(p.archivedAt) : null,
      createdAt: iso(p.createdAt),
    })),
    total: counted[0]?.count ?? 0,
  };
}

// Every project the caller reads, as id, key, name and MCP reach: the picker on an
// agent and the team's MCP switches, which need them all rather than a page.
export async function listTeamProjectOptions(
  teamId: number,
  userId: string,
  standing: TeamStanding,
): Promise<TeamProjectOption[]> {
  return db
    .select({
      id: project.id,
      key: project.key,
      ref: projectRefSql,
      name: project.name,
      mcpEnabled: project.mcpEnabled,
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(await visibleTeamProjects(teamId, userId, standing))
    .orderBy(project.key);
}

// Every project of the team with the member's place in it. The whole list, since the ones
// they are not in are what they can be added to.
export async function listTeamMemberProjects(
  teamId: number,
  userId: string,
): Promise<TeamMemberProject[]> {
  if (!(await getTeamMembership(teamId, userId))) throw new HttpError(404, 'Member not found');
  const otherOwner = alias(projectMember, 'other_owner');
  const rows = await db
    .select({
      id: project.id,
      key: project.key,
      ref: projectRefSql,
      name: project.name,
      archivedAt: project.archivedAt,
      role: projectMember.role,
      roleId: projectMember.roleId,
      roleName: teamRole.name,
      source: projectMember.source,
      hasOtherOwner: exists(
        db
          .select({ one: sql`1` })
          .from(otherOwner)
          .where(
            and(
              eq(otherOwner.projectId, project.id),
              eq(otherOwner.role, 'owner'),
              ne(otherOwner.userId, userId),
            ),
          ),
      ).mapWith(Boolean),
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .leftJoin(
      projectMember,
      and(eq(projectMember.projectId, project.id), eq(projectMember.userId, userId)),
    )
    .leftJoin(teamRole, eq(teamRole.id, projectMember.roleId))
    .where(eq(project.teamId, teamId))
    .orderBy(project.name, project.id);

  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    ref: row.ref,
    name: row.name,
    archivedAt: row.archivedAt ? iso(row.archivedAt) : null,
    membership:
      row.role === null
        ? null
        : {
            role: row.role as MemberRole,
            roleId: row.roleId,
            roleName: row.roleName,
            source: row.source as MemberSource,
            isLastOwner: row.role === 'owner' && !row.hasOtherOwner,
          },
  }));
}

// When the project's issue feed last moved. Read as the newest row rather than a
// max(), which the driver returns as a formatted string instead of a Date.
async function lastActivityAt(projectId: number): Promise<string | null> {
  const rows = await db
    .select({ createdAt: issueActivity.createdAt })
    .from(issueActivity)
    .innerJoin(issue, eq(issue.id, issueActivity.issueId))
    .where(eq(issue.projectId, projectId))
    .orderBy(desc(issueActivity.createdAt))
    .limit(1);
  return rows[0] ? iso(rows[0].createdAt) : null;
}

// Whether the project is one the team owns. The team-scoped project routes check it
// so a project of another team answers 404 rather than being acted on.
export async function teamOwnsProject(teamId: number, projectId: number): Promise<boolean> {
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.teamId, teamId)));
  return rows.length > 0;
}

// One project the team owns, with its issue stats and the reader's standing in it.
// Returns null when the project is not owned by the team, and when the caller has no
// access to it, so the route answers 404 in both cases.
export async function getTeamProject(
  teamId: number,
  projectId: number,
  userId: string,
): Promise<TeamProjectDetail | null> {
  if (!(await teamOwnsProject(teamId, projectId))) return null;

  const viewer = projectAccess(
    await getMemberContext(projectId, userId),
    await projectGrant(projectId, userId),
  );
  if (!viewer) return null;

  const readsWorkItems = hasPermission(viewer.permissions, 'work_items', 'read');
  const [activity, stats, source] = await Promise.all([
    readsWorkItems ? lastActivityAt(projectId) : null,
    readsWorkItems ? getStats([projectId]) : null,
    getMembershipSource(projectId, userId),
  ]);

  return {
    lastActivityAt: activity,
    stats,
    viewer: { ...viewer, source: source ?? 'invite' },
  };
}

// One page of a project's members, owners first and the rest newest membership
// first: who runs the project is the first thing the list has to answer. Returns
// null under the same two conditions getTeamProject does.
export async function listTeamProjectMembers(
  teamId: number,
  projectId: number,
  userId: string,
  options: MemberFilters & { limit: number; offset: number },
): Promise<TeamProjectMemberPage | null> {
  if (!(await teamOwnsProject(teamId, projectId))) return null;
  if (!(await getMembership(projectId, userId)) && !(await projectGrant(projectId, userId))) {
    return null;
  }

  const { items, total } = await listMembersPage(projectId, { ...options, order: 'owners' });

  return {
    items: items.map((m) => ({
      userId: m.userId,
      name: m.name,
      email: m.email,
      username: m.username,
      image: m.image,
      isAgent: m.isAgent,
      role: m.role,
      roleId: m.roleId,
      roleName: m.roleName,
      description: m.description,
      source: m.source,
      timezone: m.timezone,
      joinedAt: m.createdAt,
    })),
    total,
  };
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// The people across the workspace's teams, which is what a seat ceiling counts. An
// agent's bot user sits in a member list but takes no seat.
export async function listSeatHolderIds(
  workspaceId: number,
  executor: DbExecutor = db,
): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ userId: teamMember.userId })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(and(eq(team.workspaceId, workspaceId), sql`${teamMember.role} <> 'agent'`));
  return rows.map((row) => row.userId);
}

// Refuses to add this person to the team when that takes a seat the workspace does not
// have. Somebody already in another team of the workspace holds a seat.
export async function assertSeatFree(teamId: number, userId: string): Promise<void> {
  const workspaceId = await teamWorkspaceId(teamId, db);
  const { maxSeats } = await getLimits(workspaceId);
  await checkSeat(db, workspaceId, userId, maxSeats);
}

async function checkSeat(
  executor: DbExecutor,
  workspaceId: number,
  userId: string,
  maxSeats: number,
) {
  if (maxSeats === 0) return;
  const holders = await listSeatHolderIds(workspaceId, executor);
  if (!holders.includes(userId) && holders.length >= maxSeats) {
    throw new HttpError(409, `The workspace has no free seats out of ${maxSeats}`);
  }
}

export async function createTeam(
  name: string,
  slug: string,
  ownerId: string,
  workspaceId: number,
): Promise<TeamRow> {
  await assertMayCreateTeam(workspaceId, ownerId);
  const { maxTeams } = await getLimits(workspaceId);
  if (maxTeams > 0 && (await db.$count(team, eq(team.workspaceId, workspaceId))) >= maxTeams) {
    throw new HttpError(409, `The workspace already has ${maxTeams} teams`);
  }
  await assertSlugFree(slug);
  return withSlugConflict(() =>
    db.transaction(async (tx) => {
      await releaseSlug(tx, slug);
      const { team: row, membership } = await insertOwnedTeam(tx, workspaceId, name, ownerId, slug);
      const [space] = await tx
        .select({ slug: workspace.slug })
        .from(workspace)
        .where(eq(workspace.id, workspaceId));
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        workspaceSlug: space.slug,
        name: row.name,
        slug: row.slug,
        previousSlug: row.previousSlug,
        image: row.image,
        ref: teamRef(row),
        mcpEnabled: row.mcpEnabled,
        teamCycles: row.teamCycles,
        ownNotificationSettings: false,
        role: 'owner',
        via: 'member',
        source: 'invite',
        joinedAt: iso(membership.createdAt),
        projectCount: 0,
        memberCount: 1,
        ownerCount: 1,
        roleCount: 1,
        integrationCount: 0,
        agentCount: 0,
        skillCount: 0,
        toolCount: 0,
        pageCount: 0,
        privatePageCount: 0,
        createdAt: iso(row.createdAt),
      };
    }),
  );
}

async function assertSlugFree(slug: string | undefined, teamId?: number): Promise<void> {
  if (!slug) return;
  if (isReservedSlug(slug)) {
    throw new HttpError(400, `'${slug}' is reserved and cannot be a team slug`);
  }
  if (await slugTaken(db, slug, { teamId })) {
    throw new HttpError(409, 'Another team or workspace already uses this slug');
  }
}

export async function updateTeam(
  teamId: number,
  changes: { name?: string; slug?: string },
  userId: string,
): Promise<TeamRow> {
  await assertSlugFree(changes.slug, teamId);
  if (changes.slug === undefined) {
    const [current] = await db.select({ slug: team.slug }).from(team).where(eq(team.id, teamId));
    if (current?.slug === null) {
      throw new HttpError(400, "Set the team's slug before changing it");
    }
  }
  // Drizzle skips undefined values, and throws when none are left to set.
  if (changes.name !== undefined || changes.slug !== undefined) {
    await withSlugConflict(() =>
      db.transaction(async (tx) => {
        if (changes.slug !== undefined) await releaseSlug(tx, changes.slug);
        await tx
          .update(team)
          .set({
            ...changes,
            ...(changes.slug !== undefined && {
              previousSlug: previousSlugAfter(team, changes.slug),
            }),
          })
          .where(eq(team.id, teamId));
      }),
    );
  }
  const [row] = await loadTeamRows(userId, teamId);
  return row;
}

// A team holding a project or an AI agent is kept: those are people's work, and the
// delete cascades to everything the team owns. Its Docs pages go with it only when the
// workspace's owner deletes it, since a private page is seen by its author alone.
export async function deleteTeam(teamId: number, userId: string): Promise<void> {
  const [owner] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  if (!owner) return;
  const takesPages = (await getWorkspaceRole(owner.workspaceId, userId)) === 'owner';
  const skillKeys = await teamSkillObjectKeys(teamId);
  const deleted = await db.transaction(async (tx) => {
    // Taken as an upload to a page takes it, so no file is stored between the read and the delete.
    await lockWorkspaceStorage(tx, owner.workspaceId);
    const assets = await tx
      .select({ s3Key: documentAsset.s3Key })
      .from(documentAsset)
      .innerJoin(projectDocument, eq(projectDocument.id, documentAsset.documentId))
      .where(eq(projectDocument.teamId, teamId));
    const [row] = await tx
      .delete(team)
      .where(
        and(
          eq(team.id, teamId),
          sql`not exists (select 1 from ${project} where ${project.teamId} = ${team.id})`,
          sql`not exists (select 1 from ${aiAgent} where ${aiAgent.teamId} = ${team.id})`,
          takesPages
            ? undefined
            : sql`not exists (select 1 from ${projectDocument} where ${projectDocument.teamId} = ${team.id})`,
        ),
      )
      .returning({ image: team.image });
    return row ? { pageKeys: assets.map((asset) => asset.s3Key), image: row.image } : null;
  });
  if (deleted === null) {
    const holdsWork =
      (await db.$count(project, eq(project.teamId, teamId))) > 0 ||
      (await db.$count(aiAgent, eq(aiAgent.teamId, teamId))) > 0;
    throw new HttpError(
      409,
      holdsWork
        ? 'Delete the projects and AI agents of the team first'
        : 'Move or delete the Docs pages of the team first, or ask the owner of its workspace',
    );
  }
  await deleteObjects([...skillKeys, ...deleted.pageKeys]);
  await deleteUnusedAvatars([deleted.image]);
}

async function teamImage(teamId: number): Promise<string | null> {
  const [row] = await db.select({ image: team.image }).from(team).where(eq(team.id, teamId));
  return row?.image ?? null;
}

async function setTeamImage(teamId: number, image: string | null): Promise<void> {
  await db.update(team).set({ image }).where(eq(team.id, teamId));
}

export async function replaceTeamAvatar(teamId: number, file: unknown): Promise<string> {
  return uploadAvatarImage(await teamImage(teamId), file, (image) => setTeamImage(teamId, image));
}

export async function clearTeamAvatar(teamId: number): Promise<void> {
  await removeAvatarImage(await teamImage(teamId), (image) => setTeamImage(teamId, image));
}

async function membershipInTransaction(
  tx: Transaction,
  teamId: number,
  userId: string,
): Promise<TeamStanding | null> {
  const [row] = await tx
    .select({ role: teamMember.role })
    .from(teamMember)
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)));
  return row ? (row.role as TeamStanding) : null;
}

// The actor's standing raised to their workspace grant (getTeamAccess), read inside the
// transaction that locks the team.
async function actorStandingInTransaction(
  tx: Transaction,
  teamId: number,
  userId: string,
): Promise<TeamStanding | null> {
  const standing = await membershipInTransaction(tx, teamId, userId);
  return teamAccess(standing, await workspaceGrant(teamId, userId, tx))?.role ?? null;
}

// The last owner row is kept even against the workspace owner, who acts as an owner
// without one.
async function assertKeepsAnOwner(tx: Transaction, teamId: number): Promise<void> {
  const owners = await tx.$count(
    teamMember,
    and(eq(teamMember.teamId, teamId), eq(teamMember.role, 'owner')),
  );
  if (owners === 1) throw new HttpError(409, 'A team must keep at least one owner');
}

// Changes what a member ranks as in the team. An agent's standing comes from its
// agent settings, and nobody sets their own rank. Only an owner grants the owner rank
// or changes what another owner holds.
export async function setTeamMemberRole(
  teamId: number,
  actor: { userId: string; role: TeamStanding },
  userId: string,
  role: TeamRole,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.select({ id: team.id }).from(team).where(eq(team.id, teamId)).for('update');
    const actorRole = await actorStandingInTransaction(tx, teamId, actor.userId);
    if (!runsTeam(actorRole))
      throw new HttpError(403, 'Only a team owner or manager can change ranks');
    if (userId === actor.userId) throw new HttpError(409, 'You cannot change your own rank');
    const current = await membershipInTransaction(tx, teamId, userId);
    if (!current) throw new HttpError(404, 'Member not found');
    if (current === 'agent')
      throw new HttpError(409, "An agent's rank comes from its agent settings");
    if (actorRole !== 'owner' && (role === 'owner' || current === 'owner')) {
      throw new HttpError(403, 'Only a team owner can grant or take the owner rank');
    }
    if (current === 'owner' && role !== 'owner') await assertKeepsAnOwner(tx, teamId);
    await tx
      .update(teamMember)
      .set({ role })
      .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)));
  });
}

// Refuses to end a membership that would leave a project of the team without an owner:
// ending it takes the member's project memberships with it, and the project's own member
// routes refuse such a removal for the same reason. The other owner has to be named
// first, from the project's member list.
async function assertLeavesNoProjectOwnerless(
  tx: Transaction,
  teamId: number,
  userId: string,
  subject: 'You' | 'They',
): Promise<void> {
  const soleOwned = await tx
    .select({ key: project.key })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(
        eq(project.teamId, teamId),
        eq(projectMember.userId, userId),
        eq(projectMember.role, 'owner'),
        sql`(select count(*) from ${projectMember} o where o.project_id = ${project.id} and o.role = 'owner') = 1`,
      ),
    )
    .orderBy(project.key);
  if (soleOwned.length === 0) return;

  const keys = soleOwned.map((r) => r.key).join(', ');
  throw new HttpError(
    409,
    `${subject} are the only owner of ${keys}. Give each one another owner first.`,
  );
}

// Drops the person's shares of the pages they stop reading: the team's own pages, or every page of
// the workspace outside its projects when this was their last team there. The workspace's owner
// and admins read every space, so they keep their shares.
async function dropSpaceShares(tx: Transaction, teamId: number, userId: string): Promise<void> {
  const [owner] = await tx
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  if (!owner) return;
  const [manager] = await tx
    .select({ userId: workspaceManager.userId })
    .from(workspaceManager)
    .where(
      and(eq(workspaceManager.workspaceId, owner.workspaceId), eq(workspaceManager.userId, userId)),
    );
  if (manager) return;
  const [otherTeam] = await tx
    .select({ teamId: teamMember.teamId })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(
      and(
        eq(teamMember.userId, userId),
        eq(team.workspaceId, owner.workspaceId),
        ne(teamMember.teamId, teamId),
      ),
    )
    .limit(1);
  const pages = otherTeam
    ? eq(projectDocument.teamId, teamId)
    : eq(projectDocument.workspaceId, owner.workspaceId);
  await tx.delete(projectDocumentMember).where(
    and(
      eq(projectDocumentMember.userId, userId),
      inArray(
        projectDocumentMember.documentId,
        tx
          .select({ id: projectDocument.id })
          .from(projectDocument)
          .where(and(isNull(projectDocument.projectId), pages)),
      ),
    ),
  );
}

// Ends a team membership: the member leaves the team and every project it owns. What
// they already did in those projects stays — issues keep their assignee and their
// author.
async function dropTeamMembership(tx: Transaction, teamId: number, userId: string): Promise<void> {
  const teamProjects = tx
    .select({ id: project.id })
    .from(project)
    .where(eq(project.teamId, teamId));
  await tx
    .delete(projectMember)
    .where(and(eq(projectMember.userId, userId), inArray(projectMember.projectId, teamProjects)));
  await dropShares(tx, userId, teamProjects);
  await dropSpaceShares(tx, teamId, userId);
  // A pending invite this member created outlives them otherwise, keeping the
  // registration gate open on their behalf after they were removed.
  await tx
    .delete(teamInvite)
    .where(
      and(
        eq(teamInvite.teamId, teamId),
        eq(teamInvite.invitedByUserId, userId),
        eq(teamInvite.status, 'pending'),
      ),
    );
  // A column cannot keep assigning issues to someone who no longer belongs to the
  // project, the same rule remove_member follows.
  await tx
    .update(projectColumn)
    .set({ autoAssignUserId: null })
    .where(
      and(
        eq(projectColumn.autoAssignUserId, userId),
        inArray(projectColumn.projectId, teamProjects),
      ),
    );
  await tx
    .delete(teamMember)
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)));
}

// Ending even a manually granted or promoted membership would drop every project
// membership under it, including any the identity provider still grants.
async function assertNotProvisioned(
  tx: Transaction,
  teamId: number,
  userId: string,
): Promise<void> {
  const managedProject = tx
    .select({ id: project.id })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(
        eq(project.teamId, teamId),
        eq(projectMember.userId, userId),
        eq(projectMember.source, 'scim'),
      ),
    );
  const [managed] = await tx
    .select({ id: teamMember.teamId })
    .from(teamMember)
    .where(
      and(
        eq(teamMember.teamId, teamId),
        eq(teamMember.userId, userId),
        or(
          and(eq(teamMember.source, 'scim'), eq(teamMember.role, 'member')),
          exists(managedProject),
        ),
      ),
    );
  if (managed) {
    throw new HttpError(409, 'This membership is managed by SCIM');
  }
}

// Removes a member from the team. Nobody removes themselves — that is leaving the
// team.
export async function removeTeamMember(
  teamId: number,
  actorId: string,
  userId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.select({ id: team.id }).from(team).where(eq(team.id, teamId)).for('update');
    await assertCanRemoveMember(tx, teamId, actorId, userId);
    await dropTeamMembership(tx, teamId, userId);
  });
}

async function assertCanRemoveMember(
  tx: Transaction,
  teamId: number,
  actorId: string,
  userId: string,
) {
  if ((await actorStandingInTransaction(tx, teamId, actorId)) !== 'owner') {
    throw new HttpError(403, 'Only a team owner can remove members');
  }
  if (userId === actorId) throw new HttpError(409, 'Leave the team instead of removing yourself');
  const current = await membershipInTransaction(tx, teamId, userId);
  if (!current) throw new HttpError(404, 'Member not found');
  if (current === 'agent') throw new HttpError(409, 'An agent is removed with its agent settings');
  if (current === 'owner') await assertKeepsAnOwner(tx, teamId);
  await assertNotProvisioned(tx, teamId, userId);
  await assertLeavesNoProjectOwnerless(tx, teamId, userId, 'They');
}

export async function addWorkspaceMemberToTeam(
  workspaceId: number,
  actorId: string,
  userId: string,
  { teamId, fromTeamId }: { teamId: number; fromTeamId?: number },
): Promise<void> {
  if (teamId === fromTeamId) throw new HttpError(400, 'Choose a different team');
  const { maxSeats } = await getLimits(workspaceId);
  await db.transaction(async (tx) => {
    // A workspace manager without a team takes a first seat when added here.
    if (maxSeats > 0) {
      await tx
        .select({ id: workspace.id })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .for('update');
    }
    const [manager] = await tx
      .select({ id: workspaceManager.userId })
      .from(workspaceManager)
      .where(
        and(eq(workspaceManager.workspaceId, workspaceId), eq(workspaceManager.userId, actorId)),
      )
      .for('share');
    if (!manager) throw new HttpError(404, 'Workspace not found');

    // Lock both teams in the same order as deprovisioning, even for opposite moves.
    const ids = fromTeamId == null ? [teamId] : [teamId, fromTeamId];
    const teams = await tx
      .select({ id: team.id })
      .from(team)
      .where(and(eq(team.workspaceId, workspaceId), inArray(team.id, ids)))
      .orderBy(team.id)
      .for('update');
    if (teams.length !== ids.length) throw new HttpError(404, 'Team not found');
    if (!runsTeam(await actorStandingInTransaction(tx, teamId, actorId))) {
      throw new HttpError(403, 'Only a team owner or manager can add members');
    }
    const [person] = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, userId), activeWorkspacePerson(workspaceId)))
      .for('share');
    if (!person) throw new HttpError(404, 'Workspace member not found');

    if (fromTeamId != null) {
      await assertCanRemoveMember(tx, fromTeamId, actorId, userId);
    }
    await checkSeat(tx, workspaceId, userId, maxSeats);
    const [added] = await tx
      .insert(teamMember)
      .values({ teamId, userId, role: 'member' })
      .onConflictDoNothing()
      .returning({ id: teamMember.teamId });
    if (!added) throw new HttpError(409, 'Already a member of this team');
    // Retain workspace document shares when the person leaves their only other team.
    if (fromTeamId != null) await dropTeamMembership(tx, fromTeamId, userId);
  });
}

// Drops the caller's own membership, with their access to the team's projects. The
// team keeps the projects themselves. The last owner cannot leave: a team without an
// owner has nobody who can rename it. Neither can the only owner of one of its
// projects, for the same reason one project down. An agent cannot either: its standing
// is written with the agent and nothing puts it back, so leaving would strand it.
export async function leaveTeam(teamId: number, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.select({ id: team.id }).from(team).where(eq(team.id, teamId)).for('update');
    const role = await membershipInTransaction(tx, teamId, userId);
    if (!role) throw new HttpError(404, 'Member not found');
    if (role === 'agent') throw new HttpError(409, 'An agent is removed with its agent settings');
    if (role === 'owner') {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(teamMember)
        .where(and(eq(teamMember.teamId, teamId), eq(teamMember.role, 'owner')));
      if (count === 1) throw new HttpError(409, 'The last owner cannot leave the team');
    }
    await assertNotProvisioned(tx, teamId, userId);
    await assertLeavesNoProjectOwnerless(tx, teamId, userId, 'You');
    await dropTeamMembership(tx, teamId, userId);
  });
}

// What an account leaves in the workspaces, as it is deleted. A workspace it owns that holds
// none of people's work (workspaceHoldsWork) goes with the account, teams and all; any other
// passes to the instance owner, so its people keep a workspace somebody manages. In every workspace, the
// teams and projects it owned alone pass to the workspace's owner.
export async function releaseWorkspaces(userId: string): Promise<void> {
  const owned = await db
    .select({ workspaceId: workspaceManager.workspaceId })
    .from(workspaceManager)
    .where(and(eq(workspaceManager.userId, userId), eq(workspaceManager.role, 'owner')));
  const [instanceOwner] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, 'god'))
    .orderBy(user.createdAt)
    .limit(1);
  const successor = instanceOwner?.id;
  for (const { workspaceId } of owned) {
    if (!(await workspaceHoldsWork(workspaceId))) {
      const avatars = await workspaceAvatars(workspaceId);
      await db.delete(workspace).where(eq(workspace.id, workspaceId));
      await deleteUnusedAvatars(avatars);
      continue;
    }
    if (!successor || successor === userId) continue;
    await db.transaction(async (tx) => {
      await tx
        .delete(workspaceManager)
        .where(
          and(eq(workspaceManager.workspaceId, workspaceId), eq(workspaceManager.userId, userId)),
        );
      await tx
        .insert(workspaceManager)
        .values({ workspaceId, userId: successor, role: 'owner' })
        .onConflictDoUpdate({
          target: [workspaceManager.workspaceId, workspaceManager.userId],
          set: { role: 'owner' },
        });
      await tx.update(workspace).set({ inherited: true }).where(eq(workspace.id, workspaceId));
    });
  }
  const joined = await db
    .selectDistinct({ workspaceId: team.workspaceId })
    .from(team)
    .innerJoin(teamMember, eq(teamMember.teamId, team.id))
    .where(eq(teamMember.userId, userId));
  for (const { workspaceId } of joined) await dropWorkspaceMemberships(workspaceId, userId);
  forgetWorkspaceLocks();
}

// Takes a person out of every team of the workspace, and with that out of all of its
// projects: what the workspace's identity provider does when it deprovisions them. A
// team or project they own alone passes to the workspace owner, so none is left with
// nobody who can manage it.
export async function dropWorkspaceMemberships(workspaceId: number, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const teams = await tx
      .select({ id: team.id })
      .from(team)
      .innerJoin(teamMember, eq(teamMember.teamId, team.id))
      .where(and(eq(team.workspaceId, workspaceId), eq(teamMember.userId, userId)))
      .orderBy(team.id)
      .for('update');
    const [owner] = await tx
      .select({ userId: workspaceManager.userId })
      .from(workspaceManager)
      .where(
        and(eq(workspaceManager.workspaceId, workspaceId), eq(workspaceManager.role, 'owner')),
      );
    for (const { id: teamId } of teams) {
      if (owner && owner.userId !== userId) {
        await handOverSoleOwnership(tx, teamId, userId, owner.userId);
      }
      await dropTeamMembership(tx, teamId, userId);
    }
  });
}

// Makes the successor the owner of what the person owns alone in the team: the team
// itself and any of its projects. A project membership stands on a team one, so the
// successor joins the team first.
async function handOverSoleOwnership(
  tx: Transaction,
  teamId: number,
  userId: string,
  successorId: string,
): Promise<void> {
  const owners = await tx
    .select({ userId: teamMember.userId })
    .from(teamMember)
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.role, 'owner')));
  const ownsTeamAlone = owners.length === 1 && owners[0]!.userId === userId;
  const soleProjects = await tx
    .select({ id: project.id })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(
        eq(project.teamId, teamId),
        eq(projectMember.userId, userId),
        eq(projectMember.role, 'owner'),
        sql`(select count(*) from ${projectMember} o where o.project_id = ${project.id} and o.role = 'owner') = 1`,
      ),
    );
  if (!ownsTeamAlone && soleProjects.length === 0) return;

  await tx
    .insert(teamMember)
    .values({ teamId, userId: successorId, role: ownsTeamAlone ? 'owner' : 'member' })
    .onConflictDoNothing();
  if (ownsTeamAlone) {
    await tx
      .update(teamMember)
      .set({ role: 'owner' })
      .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, successorId)));
  }
  if (soleProjects.length > 0) {
    // Not a SCIM row any more: the next sync must not take the ownership back.
    await tx
      .insert(projectMember)
      .values(
        soleProjects.map(({ id }) => ({
          projectId: id,
          userId: successorId,
          role: 'owner',
          roleId: null,
        })),
      )
      .onConflictDoUpdate({
        target: [projectMember.projectId, projectMember.userId],
        set: { role: 'owner', roleId: null, source: 'invite' },
      });
  }
}
