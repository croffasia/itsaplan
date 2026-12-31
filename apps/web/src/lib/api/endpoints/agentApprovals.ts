import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';
import type { StateType } from './columns';
import type { InboxScope } from './notifications';

interface ApprovalPerson {
  id: string;
  name: string;
  image: string | null;
}

// Something that belongs to an object. `stays` marks what outlives it.
export interface ApprovalSubjectContent {
  of: string;
  count: number;
  stays?: boolean;
}

export interface ApprovalSubjectCard {
  // Null for an object the action creates.
  id: number | string | null;
  name: string;
  // The project a page belongs to, null for one of a team or of the workspace.
  projectId?: number | null;
  key?: string;
  state?: { name: string; type: StateType; color: string };
  color?: string;
  icon?: string | null;
  text?: string;
  person?: ApprovalPerson | null;
  place?: string;
  priority?: string | null;
  start?: string | null;
  end?: string | null;
  progress?: { completed: number; canceled: number; total: number };
  minutes?: number;
  bytes?: number;
  isOwner?: boolean;
  contents?: ApprovalSubjectContent[];
  // The first subtasks right under an issue that is deleted or archived.
  subtasks?: ApprovalSubjectCard[];
  // The notes of a canvas: x, y, width, height and color of each.
  notes?: [number, number, number, number, string][];
  noteChanges?: ApprovalNoteChange[];
}

// What an action does to the notes of a canvas, with the texts of the first of them, and to the
// lines between them.
export interface ApprovalNoteChange {
  kind: 'added' | 'changed' | 'removed' | 'linked' | 'unlinked';
  count: number;
  texts: string[];
}

// What an action changes, as it was when the agent asked.
export interface ApprovalSubject {
  kind: string;
  effect: 'create' | 'change' | 'archive' | 'delete';
  cards: ApprovalSubjectCard[];
  // More than there are cards for an action on many objects. `others` names the rest, and
  // `contents` is what belongs to all of them.
  total: number;
  others?: string[];
  contents?: ApprovalSubjectContent[];
  // The arguments the cards already tell.
  covers: string[];
  // What the arguments change, by argument, and the names of what those values point at.
  before: Record<string, unknown>;
  beforeRefs: Record<string, string>;
}

// An action an agent asked a person to approve.
export interface AgentApproval {
  id: number;
  status: 'pending' | 'approved' | 'rejected' | 'canceled';
  title: string;
  action: string;
  args: Record<string, unknown>;
  // A long text of `args` is given by its start only.
  isCut: boolean;
  // The names of what the arguments point at by id, by argument.
  refs: Record<string, string>;
  // Null for a tool of an integration.
  subject: ApprovalSubject | null;
  // The comment the agent told people of the request in.
  commentId: string | null;
  agent: { id: number; username: string; name: string; image: string | null };
  teamId: number;
  project: { id: number; name: string; ref: string } | null;
  issue: {
    id: number;
    identifier: string;
    title: string;
    state: { name: string; type: StateType; color: string } | null;
  } | null;
  runId: number | null;
  // Null for the Agents channel. A channel deleted since has no name.
  channel: { id: number; name: string | null } | null;
  // The person the agent worked for.
  requestedBy: ApprovalPerson | null;
  assignee: ApprovalPerson | null;
  decidedBy: ApprovalPerson | null;
  decidedAt: string | null;
  comment: string | null;
  // Why the approved action failed. Null while it is being done or once it was cut off, empty
  // once it succeeded.
  result: string | null;
  failed: boolean;
  // Approved, and its call never answered: the api stopped while it ran.
  isCutOff: boolean;
  canDecide: boolean;
  // False for one seen only by a comment that tells of it: what the agent sent is left out.
  canOpen: boolean;
  createdAt: string;
}

export interface ApprovalListParams {
  scope?: InboxScope;
  state?: 'open' | 'decided';
  mine?: boolean;
  issueId?: number;
  documentId?: number;
  initiativeId?: number;
  noteBoardId?: number;
  // A channel of an edition, or the Agents one.
  channel?: number | 'agents';
}

export interface ApprovalCounts {
  mine: number;
  all: number;
  total: number;
}

// An empty list is sent too: it asks for no request, and an absent one for all of them.
function scopeQuery(scope: InboxScope | undefined): Record<string, string> {
  if (!scope) return {};
  if ('workspaceId' in scope) return { workspaceId: String(scope.workspaceId) };
  const { projectIds, teamIds = [] } = scope;
  return { projectIds: projectIds.join(','), teamIds: teamIds.join(',') };
}

// A page shows a request under the comment that tells of it, so it reads as many as it can at once.
const PAGE_LIMIT = '100';

export const listApprovals = (
  { scope, state, mine, channel, ...page }: ApprovalListParams,
  cursor: number | null,
) => {
  const query = new URLSearchParams(scopeQuery(scope));
  if (state) query.set('state', state);
  if (mine) query.set('mine', 'true');
  for (const [key, id] of Object.entries(page)) {
    if (id == null) continue;
    query.set(key, String(id));
    query.set('limit', PAGE_LIMIT);
  }
  if (channel != null) query.set('channel', String(channel));
  if (cursor != null) query.set('cursor', String(cursor));
  return request<{ items: AgentApproval[]; nextCursor: number | null }>(
    `/agent-approvals?${query}`,
  );
};

export const countApprovals = (scope: InboxScope, channel?: ApprovalListParams['channel']) => {
  const query = new URLSearchParams(scopeQuery(scope));
  if (channel != null) query.set('channel', String(channel));
  return request<ApprovalCounts>(`/agent-approvals/count?${query}`);
};

export const countPageApprovals = (page: Pick<ApprovalListParams, 'issueId' | 'documentId'>) => {
  const query = new URLSearchParams();
  for (const [key, id] of Object.entries(page)) if (id != null) query.set(key, String(id));
  return request<ApprovalCounts>(`/agent-approvals/count?${query}`);
};

export const getApproval = (id: number) => request<AgentApproval>(`/agent-approvals/${id}`);

export const listApprovalAssignees = (id: number) =>
  request<ApprovalPerson[]>(`/agent-approvals/${id}/assignees`);

export const decideApproval = (id: number, body: { approve: boolean; comment?: string }) =>
  request<AgentApproval>(`/agent-approvals/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const assignApproval = (id: number, userId: string) =>
  request<void>(`/agent-approvals/${id}/assignee`, {
    method: 'PUT',
    body: JSON.stringify({ userId }),
  });

// An action of a team's agents, and whether a person approves it before it is done.
export interface ApprovalAction {
  action: string;
  title: string;
  description: string;
  // 'app' for the app's own, an integration's key, or a source of the team's own tools.
  group: string;
  groupLabel: string | null;
  effect: 'write' | 'send' | 'delete';
  ask: boolean;
}

export interface ApprovalActionListParams extends PageParams {
  search?: string;
  groups?: string[];
}

export const listApprovalActions = (teamId: number, params: ApprovalActionListParams) =>
  request<Page<ApprovalAction>>(
    `/teams/${teamId}/approval-actions${pageQuery(params, {
      search: params.search,
      group: params.groups?.join(','),
    })}`,
  );

export const listApprovalActionOptions = (teamId: number) =>
  request<ApprovalAction[]>(`/teams/${teamId}/approval-actions/options`);

export const setApprovalActions = (teamId: number, actions: string[], ask: boolean) =>
  request<void>(`/teams/${teamId}/approval-actions`, {
    method: 'PUT',
    body: JSON.stringify({ actions, ask }),
  });
