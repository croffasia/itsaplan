import { request } from '@/lib/api/core/client';
import type { ActivityPayload, FeedCursor } from '@/lib/api/endpoints/activity';
import type { Burnup } from '@/lib/api/endpoints/analytics';
import type { ScopeReport } from '@/lib/api/endpoints/cycles';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';
import type { Label, LabelGroup } from '@/lib/api/endpoints/labels';

export type InitiativeStatus = 'proposed' | 'planned' | 'active' | 'completed' | 'canceled';

export type InitiativeHealth = 'on_track' | 'at_risk' | 'off_track';

export interface InitiativeProgress {
  completed: number;
  canceled: number;
  total: number;
}

// A project holding issues of an initiative that the reader sees.
export interface InitiativeProject {
  id: number;
  key: string;
  ref: string;
  name: string;
}

// The team leading an initiative.
export interface InitiativeTeam {
  id: number;
  name: string;
  ref: string;
  image: string | null;
}

export interface InitiativeOwner {
  id: string;
  name: string;
  image: string | null;
}

export interface Initiative {
  id: number;
  workspaceId: number;
  // Null for a global initiative, one no team leads.
  teamId: number | null;
  team: InitiativeTeam | null;
  projects: InitiativeProject[];
  title: string;
  description: string;
  status: InitiativeStatus;
  ownerUserId: string | null;
  owner: InitiativeOwner | null;
  priority: string | null;
  startDate: string | null;
  targetDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  labelIds: number[];
  labels: { id: number; name: string; color: string }[];
  progress: InitiativeProgress;
  health: InitiativeHealth | null;
  favorite: boolean;
  // Whether the viewer may change it, and delete it.
  editable: boolean;
  deletable: boolean;
}

// An initiative as a filter or chart option.
export interface InitiativeOption {
  id: number;
  // Null for a global initiative.
  teamId: number | null;
  title: string;
  status: InitiativeStatus;
}

// An open initiative an issue can join, with its lead team.
export interface LinkableInitiative {
  id: number;
  title: string;
  status: InitiativeStatus;
  team: InitiativeTeam | null;
}

// An initiative found by the command palette.
export interface InitiativeSearchHit {
  id: number;
  title: string;
  workspaceId: number;
  // Null for a global initiative.
  teamId: number | null;
}

// Columns the initiative list can be sorted by, server-side. progress and health
// are derived and not sortable.
export const INITIATIVE_SORTS = [
  'targetDate',
  'startDate',
  'priority',
  'title',
  'owner',
  'createdAt',
  'updatedAt',
] as const;

export type InitiativeSort = (typeof INITIATIVE_SORTS)[number];

// What a list of initiatives is narrowed by. 'none' in owners, priorities, healths and labels
// matches an initiative without one. `teams` holds the ids of the lead teams, where 'none'
// is a global initiative.
export interface InitiativeFilter {
  statuses?: string[];
  owners?: string[];
  priorities?: string[];
  healths?: string[];
  labels?: string[];
  teams?: string[];
  search?: string;
  sort?: InitiativeSort;
  dir?: 'asc' | 'desc';
}

export type InitiativeListParams = InitiativeFilter & PageParams;

// Where a list reads its initiatives: one project, or the Home of a workspace, narrowed to some
// of its projects when `projectIds` is set.
export type InitiativeScope =
  | { kind: 'project'; projectKey: string }
  | { kind: 'workspace'; workspaceId: number; projectIds: number[] | null };

export const initiativeScopeKey = (scope: InitiativeScope) =>
  scope.kind === 'project'
    ? scope.projectKey
    : `workspace:${scope.workspaceId}:${scope.projectIds?.join(',') ?? 'all'}`;

const scopePath = (scope: InitiativeScope) =>
  scope.kind === 'project'
    ? `/projects/${encodeURIComponent(scope.projectKey)}/initiatives`
    : `/workspaces/${scope.workspaceId}/initiatives`;

const filterQuery = (scope: InitiativeScope, filter: InitiativeFilter) => ({
  status: filter.statuses?.join(','),
  owner: filter.owners?.join(','),
  priority: filter.priorities?.join(','),
  health: filter.healths?.join(','),
  label: filter.labels?.join(','),
  team: filter.teams?.join(','),
  search: filter.search,
  sort: filter.sort,
  dir: filter.dir,
  ids: scope.kind === 'workspace' ? scope.projectIds?.join(',') : undefined,
});

export const INITIATIVE_GROUPINGS = [
  'status',
  'priority',
  'owner',
  'team',
  'label',
  'none',
] as const;

export type InitiativeGrouping = (typeof INITIATIVE_GROUPINGS)[number];

// One group of a list, with its first page and its total. `key` is the status, priority,
// health, owner user id or team id it holds, or the comma-separated ids of its labels, which
// share one name; 'none' for an initiative without one (a global one by team), and 'all' for a
// list without groups. An initiative with several labels is in the group of each.
export interface InitiativeGroup {
  key: string;
  items: Initiative[];
  total: number;
}

// What the viewer may do with the global initiatives of a workspace, and the teams of it
// they create initiatives for.
export interface InitiativePermissions {
  read: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  createTeams: number[];
}

export interface InitiativeOwnerOption {
  userId: string;
  name: string;
  image: string | null;
  // A deactivated account is listed for the filters, never offered as a new owner.
  active: boolean;
}

export interface NewInitiativeInput {
  title: string;
  description?: string;
  status?: InitiativeStatus;
  ownerUserId?: string | null;
  priority?: string | null;
  startDate?: string | null;
  targetDate?: string | null;
  labelIds?: number[];
  // On Home only: the lead team, or null for a global initiative.
  teamId?: number | null;
}

export interface InitiativePatch {
  title?: string;
  description?: string;
  status?: InitiativeStatus;
  ownerUserId?: string | null;
  priority?: string | null;
  startDate?: string | null;
  targetDate?: string | null;
  labelIds?: number[];
  teamId?: number | null;
}

// One entry in an initiative's feed: an event of the initiative itself (source
// 'initiative') or the activity of a linked issue (source 'issue', carrying the
// issue's id and identifier so the row can link to it).
export interface InitiativeFeedItem {
  id: number;
  source: 'initiative' | 'issue';
  kind: 'comment' | 'activity';
  actorUserId: string | null;
  actorName: string | null;
  body: string | null;
  action: string | null;
  payload: ActivityPayload;
  createdAt: string;
  issueId: number | null;
  issueIdentifier: string | null;
  // The project of a linked issue, for its link.
  projectRef: string | null;
}

export interface InitiativeFeedPage {
  items: InitiativeFeedItem[];
  nextCursor: FeedCursor | null;
}

// Collection ops take the project or the workspace they read; ops on one initiative take
// its own id and hit /initiatives/:id (like issues).
export const listInitiatives = (scope: InitiativeScope, params: InitiativeListParams) =>
  request<Page<Initiative>>(`${scopePath(scope)}${pageQuery(params, filterQuery(scope, params))}`);

export const listInitiativeGroups = (
  scope: InitiativeScope,
  grouping: InitiativeGrouping | 'health',
  filter: InitiativeFilter,
  pageSize: number,
) => {
  const q = new URLSearchParams({ group: grouping, pageSize: String(pageSize) });
  for (const [key, value] of Object.entries(filterQuery(scope, filter))) {
    if (value) q.set(key, value);
  }
  return request<InitiativeGroup[]>(`${scopePath(scope)}/groups?${q.toString()}`);
};

export const initiativePermissions = (workspaceId: number) =>
  request<InitiativePermissions>(`/workspaces/${workspaceId}/initiatives/permissions`);

// The caller's open initiatives in the workspace that are off track or due by `dueTo`.
export const listAwaitingInitiatives = (workspaceId: number, dueTo: string) =>
  request<Initiative[]>(`/workspaces/${workspaceId}/initiatives/awaiting?dueTo=${dueTo}`);

// The people of a workspace, marked with whether each may own an initiative.
export const listInitiativeOwnerOptions = (workspaceId: number) =>
  request<InitiativeOwnerOption[]>(`/workspaces/${workspaceId}/initiatives/owners/options`);

export const listInitiativeOptions = (
  projectKey: string,
  params: { search?: string; include?: number[] },
) => {
  const q = new URLSearchParams();
  if (params.search) q.set('search', params.search);
  if (params.include?.length) q.set('include', params.include.join(','));
  const qs = q.toString();
  return request<InitiativeOption[]>(
    `/projects/${projectKey}/initiatives/options${qs ? `?${qs}` : ''}`,
  );
};

// The open initiatives an issue can join: with no search, the 5 most recently active of its
// project, or of the workspace without one; with a search, every match it can join.
export const listLinkableInitiatives = (
  workspaceId: number,
  params: { search?: string; projectId?: number },
) => {
  const q = new URLSearchParams();
  if (params.search) q.set('search', params.search);
  if (params.projectId) q.set('projectId', String(params.projectId));
  const qs = q.toString();
  return request<LinkableInitiative[]>(
    `/workspaces/${workspaceId}/initiatives/linkable${qs ? `?${qs}` : ''}`,
  );
};

// The labels an initiative may take: of the projects of its lead team (`teamId` for a new
// one) and of the projects holding its issues, with their groups.
export const listInitiativeLabelOptions = (
  workspaceId: number,
  params: { teamId?: number | null; initiativeId?: number },
) => {
  const q = new URLSearchParams();
  if (params.teamId != null) q.set('teamId', String(params.teamId));
  if (params.initiativeId) q.set('initiativeId', String(params.initiativeId));
  const qs = q.toString();
  return request<{ labels: Label[]; groups: LabelGroup[] }>(
    `/workspaces/${workspaceId}/initiatives/labels/options${qs ? `?${qs}` : ''}`,
  );
};

// Title search over the initiatives the user sees, or over those of projectId only.
export const searchInitiatives = (params: { q: string; projectId?: number }) => {
  const q = new URLSearchParams({ q: params.q });
  if (params.projectId) q.set('projectId', String(params.projectId));
  return request<InitiativeSearchHit[]>(`/initiatives/search?${q.toString()}`);
};

export const getInitiative = (id: number) => request<Initiative>(`/initiatives/${id}`);

// How an initiative is going, read now: its linked issues by assignee and label, and its
// burnup from its start with the forecast finish date and the target date.
export interface InitiativeReport extends ScopeReport {
  initiativeId: number;
  burnup: Burnup;
}

export const getInitiativeReport = (id: number) =>
  request<InitiativeReport>(`/initiatives/${id}/report`);

// An initiative with its report's summary and burnup, as a dashboard shows it.
export interface InitiativeProgressReport {
  initiative: Initiative;
  summary: ScopeReport['summary'];
  burnup: Burnup;
}

export const getInitiativeProgress = (id: number) =>
  request<InitiativeProgressReport>(`/initiatives/${id}/progress`);

export const setInitiativeFavorite = (id: number, favorite: boolean) =>
  request<void>(`/initiatives/${id}/favorite`, { method: favorite ? 'PUT' : 'DELETE' });

// Where a new initiative is created: in a project, led by its team, or on Home, where the
// input's teamId picks the lead team.
export type InitiativeTarget = { projectKey: string } | { workspaceId: number };

export const createInitiative = (target: InitiativeTarget, input: NewInitiativeInput) =>
  request<Initiative>(
    'projectKey' in target
      ? `/projects/${encodeURIComponent(target.projectKey)}/initiatives`
      : `/workspaces/${target.workspaceId}/initiatives`,
    { method: 'POST', body: JSON.stringify(input) },
  );

export const updateInitiative = (id: number, patch: InitiativePatch) =>
  request<Initiative>(`/initiatives/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteInitiative = (id: number) =>
  request<void>(`/initiatives/${id}`, { method: 'DELETE' });

export const listInitiativeFeed = (
  id: number,
  params: { cursor?: FeedCursor | null; limit?: number; changes?: boolean } = {},
) => {
  const q = new URLSearchParams();
  if (params.limit) q.set('limit', String(params.limit));
  if (params.changes) q.set('changes', 'true');
  if (params.cursor) q.set('cursor', JSON.stringify(params.cursor));
  const qs = q.toString();
  return request<InitiativeFeedPage>(`/initiatives/${id}/feed${qs ? `?${qs}` : ''}`);
};

// A comment of the initiative itself. Its own @-mentions reach the people and agents of the
// initiative's projects.
export const addInitiativeComment = (id: number, input: { body: string; replyToId?: number }) =>
  request<{ id: number }>(`/initiatives/${id}/comments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateInitiativeComment = (commentId: number, body: string) =>
  request<{ id: number }>(`/initiative-comments/${commentId}`, {
    method: 'PATCH',
    body: JSON.stringify({ body }),
  });

export const deleteInitiativeComment = (commentId: number) =>
  request<void>(`/initiative-comments/${commentId}`, { method: 'DELETE' });

export const addInitiativeCommentReaction = (commentId: number, emoji: string) =>
  request<void>(`/initiative-comments/${commentId}/reactions`, {
    method: 'POST',
    body: JSON.stringify({ emoji }),
  });

export const removeInitiativeCommentReaction = (commentId: number, emoji: string) =>
  request<void>(`/initiative-comments/${commentId}/reactions/${encodeURIComponent(emoji)}`, {
    method: 'DELETE',
  });
