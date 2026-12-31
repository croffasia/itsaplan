import type { AnalyticsStats } from '@/lib/api/endpoints/analytics';
import type { AccessVia, Project } from '@/lib/api/endpoints/projects';
import { request, uploadFile } from '@/lib/api/core/client';
import type { Permissions } from '@/lib/api/endpoints/roles';
import type { AvatarResponse } from '@/lib/api/endpoints/avatars';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';
import {
  memberListQuery,
  type MemberListParams,
  type MemberRole,
  type MemberRow,
} from '@/lib/api/endpoints/members';

// A team the caller belongs to. It owns projects and holds its own member list.
export interface Team {
  id: number;
  workspaceId: number;
  workspaceSlug: string;
  name: string;
  // The team's segment in the app's paths (/acme/ops/MKT). Null until an owner sets one.
  slug: string | null;
  // The slug before the last change; its paths lead to the current one.
  previousSlug: string | null;
  // The relative URL of its uploaded avatar; null shows its initials.
  image: string | null;
  // The slug, or the id while there is none: what the paths carry.
  ref: string;
  // Whether the team is reachable over MCP at all, set in its MCP section. Off closes
  // its own resources and every project it owns.
  mcpEnabled: boolean;
  // Whether the team plans in team cycles, which take issues of any of its projects,
  // instead of cycles of each project.
  teamCycles: boolean;
  // The timezone where the cycles of the team and of its projects start and end.
  timezone: string;
  // Whether the team still sends notifications through settings of its own instead of its
  // workspace's.
  ownNotificationSettings: boolean;
  // The caller's rank in the team. The API also answers an agent's own key, which reads
  // 'agent' there; an agent never opens this app, so a person's rank is what arrives.
  role: TeamRole;
  // The rank of the caller's own membership, which leaving checks: role can be higher,
  // raised by their role in the workspace. null when they are not in the team.
  memberRole: TeamRole | null;
  // 'workspace' when the caller is not in the team and reaches it through their role in
  // its workspace; source and joinedAt are then the team's defaults.
  via: 'member' | 'workspace';
  // How the caller's own membership came about. A provisioned one is the identity
  // provider's: the team cannot be left while it stands.
  source: 'invite' | 'scim';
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
  // Pages of the team's own Docs, outside its projects. 0 unless the caller owns the team.
  pageCount: number;
  privatePageCount: number;
  createdAt: string;
}

export type TeamRole = 'owner' | 'manager' | 'member';

// One member of a team: a person, or the bot user of one of its agents. An agent's
// standing in the team is 'agent' and says nothing about what it may do — that is the
// role each of its project memberships carries.
export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: TeamRole | 'agent';
  // 'scim' when a provisioned group granted this membership. It ends at the identity
  // provider, so the list does not remove it.
  source: 'invite' | 'scim';
  agentId: number | null;
  username: string | null;
  joinedAt: string;
}

// A project the team owns. `isMember` is whether the caller has a membership of it; whoever
// runs the team opens it without one.
export interface TeamProject {
  id: number;
  key: string;
  // "<teamRef>.<key>", see Project.ref.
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

// What a team's project list asks for: the window, and a search over the key and the
// name. The search runs on the server, so the page and the total agree.
export interface TeamProjectListParams extends PageParams {
  search?: string;
}

// A project as the pickers read it, plus the MCP reach the team's switches set.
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
  membership:
    (Pick<MemberRow, 'role' | 'roleId' | 'roleName' | 'source'> & { isLastOwner: boolean }) | null;
}

export interface TeamDetail extends Team {
  // What the caller may do with the resources the team holds for all its projects.
  // Owners and managers get the full matrix; a member gets the permissions of their
  // project roles in the team, merged.
  permissions: Permissions;
  // The people who run the team, owners first.
  leads: TeamLead[];
}

export interface TeamLead {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: 'owner' | 'manager';
}

// One project the team owns, as its row in the team panel opens it: how its issues
// stand, and where the reader stands in it. Its members are a page of their own.
export interface TeamProjectDetail {
  lastActivityAt: string | null;
  // Null for a reader without work items.
  stats: AnalyticsStats | null;
  // The reader's access to the project. A provisioned membership ends at the identity
  // provider, so it cannot be left here.
  viewer: {
    role: MemberRole;
    via: AccessVia;
    source: 'invite' | 'scim';
    permissions: Permissions;
  };
}

// One member of a project the team owns. The access their membership resolves to is
// the matrix of the role they hold, which the reader already has from the team's
// roles.
export interface TeamProjectMember {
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
  source: 'invite' | 'scim';
  timezone: string;
  joinedAt: string;
}

// A team's MCP settings: the switch, and which of its projects the reach covers.
export interface TeamMcpSettings {
  enabled: boolean;
  projects: { projectId: number; enabled: boolean }[];
}

export interface TeamProjectDefaults {
  defaultAgentIds: number[];
}

export const listTeams = () => request<Team[]>('/teams');

export const getTeam = (teamId: number) => request<TeamDetail>(`/teams/${teamId}`);

// One page of the team's members. `search` matches the name, the address or the
// handle.
export const listTeamMembers = (teamId: number, params: MemberListParams) =>
  request<Page<TeamMember>>(`/teams/${teamId}/members${memberListQuery(params)}`);

// Every project of the team with the member's role in it, for an owner or a manager.
export const listTeamMemberProjects = (teamId: number, userId: string) =>
  request<TeamMemberProject[]>(`/teams/${teamId}/members/${encodeURIComponent(userId)}/projects`);

// One page of the projects the team owns. `search` matches the key or the name.
export const listTeamProjects = (teamId: number, params: TeamProjectListParams) =>
  request<Page<TeamProject>>(
    `/teams/${teamId}/projects${pageQuery(params, { search: params.search })}`,
  );

// Every project the reader has in the team, for the agent's project picker and the
// MCP switches.
export const listTeamProjectOptions = (teamId: number) =>
  request<TeamProjectOption[]>(`/teams/${teamId}/projects/options`);

export const getTeamProject = (teamId: number, projectId: number) =>
  request<TeamProjectDetail>(`/teams/${teamId}/projects/${projectId}`);

// One page of a project's members. `search` matches the name, the address or the
// handle.
export const listTeamProjectMembers = (
  teamId: number,
  projectId: number,
  params: MemberListParams,
) =>
  request<Page<TeamProjectMember>>(
    `/teams/${teamId}/projects/${projectId}/members${memberListQuery(params)}`,
  );

export const createTeam = (input: { name: string; slug: string; workspaceId: number }) =>
  request<Team>('/teams', { method: 'POST', body: JSON.stringify(input) });

export const updateTeam = (teamId: number, input: { name?: string; slug?: string }) =>
  request<Team>(`/teams/${teamId}`, { method: 'PATCH', body: JSON.stringify(input) });

export const deleteTeam = (teamId: number) =>
  request<void>(`/teams/${teamId}`, { method: 'DELETE' });

export const uploadTeamAvatar = (teamId: number, file: File) =>
  uploadFile<AvatarResponse>(`/teams/${teamId}/avatar`, 'POST', file);

export const removeTeamAvatar = (teamId: number) =>
  request<void>(`/teams/${teamId}/avatar`, { method: 'DELETE' });

export const leaveTeam = (teamId: number) =>
  request<void>(`/teams/${teamId}/leave`, { method: 'POST' });

export const setTeamMemberRole = (teamId: number, userId: string, role: TeamRole) =>
  request<void>(`/teams/${teamId}/members/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });

export const removeTeamMember = (teamId: number, userId: string) =>
  request<void>(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' });

export const updateTeamMcp = (
  teamId: number,
  patch: { enabled?: boolean; projects?: { projectId: number; enabled: boolean }[] },
) =>
  request<TeamMcpSettings>(`/teams/${teamId}/mcp`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const getTeamProjectDefaults = (teamId: number) =>
  request<TeamProjectDefaults>(`/teams/${teamId}/project-defaults`);

export const updateTeamProjectDefaults = (teamId: number, defaultAgentIds: number[]) =>
  request<TeamProjectDefaults>(`/teams/${teamId}/project-defaults`, {
    method: 'PATCH',
    body: JSON.stringify({ defaultAgentIds }),
  });

// The projects a team owns: created, copied, and deleted by the team's own ranks
// (owner/manager create and copy, owner deletes) rather than by project membership.
// With templateId the project starts with what that project template holds.
export const createTeamProject = (
  teamId: number,
  input: {
    key: string;
    name: string;
    description?: string;
    preset?: string;
    templateId?: number;
  },
) =>
  request<Project>(`/teams/${teamId}/projects`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const copyTeamProject = (
  teamId: number,
  projectId: number,
  input: {
    key: string;
    name: string;
    description?: string;
    // One key per part (useCopyColumns); an omitted key is not copied. The API
    // force-enables dependencies (a view needs its states/types/labels/fields).
    include?: Record<string, boolean>;
  },
) =>
  request<Project>(`/teams/${teamId}/projects/${projectId}/copy`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateTeamProject = (
  teamId: number,
  projectId: number,
  patch: { key?: string; name?: string; description?: string },
) =>
  request<Project>(`/teams/${teamId}/projects/${projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const archiveTeamProject = (teamId: number, projectId: number) =>
  request<Project>(`/teams/${teamId}/projects/${projectId}/archive`, { method: 'POST' });

export const restoreTeamProject = (teamId: number, projectId: number) =>
  request<Project>(`/teams/${teamId}/projects/${projectId}/restore`, { method: 'POST' });

export const deleteTeamProject = (teamId: number, projectId: number) =>
  request<void>(`/teams/${teamId}/projects/${projectId}`, { method: 'DELETE' });
