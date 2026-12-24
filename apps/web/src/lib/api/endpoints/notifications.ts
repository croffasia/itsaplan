import { request } from '@/lib/api/core/client';
import type { StateType } from '@/lib/api/endpoints/columns';

// Inbox notifications. Each row is enriched with the issue or the document and the
// place it is in, so the list renders without extra calls.
export type NotificationType =
  'assigned' | 'mentioned' | 'commented' | 'state_changed' | 'reacted' | 'join_request';

// A type of the core's, or one of a kind an extension adds (`useNotificationKinds` of `@/cloud`).
export type AnyNotificationType = NotificationType | (string & {});

// The issue fields are set on an issue's notification, the document fields on a
// document's.
export interface Notification {
  id: number;
  type: AnyNotificationType;
  actorUserId: string | null;
  actorName: string | null;
  // The actor's current avatar, a person's or an agent's.
  actorImage: string | null;
  readAt: string | null;
  snoozedUntil: string | null;
  createdAt: string;
  issueId: number | null;
  issueSeq: number | null;
  issueTitle: string | null;
  issueStateType: StateType | null;
  // Set while the comment it is about still exists.
  issueCommentId: number | null;
  documentId: number | null;
  documentTitle: string | null;
  documentIcon: string | null;
  // Set when the mention is in a comment on the document.
  documentCommentId: string | null;
  workspaceId: number;
  // Null for a page of a team's own Docs or of the workspace's.
  projectId: number | null;
  projectKey: string | null;
  projectName: string | null;
  // The team of a page of a team's own Docs; null otherwise.
  documentTeamId: number | null;
  documentTeamName: string | null;
  // The initiative a comment notification is about; null otherwise.
  initiativeId: number | null;
  initiativeTitle: string | null;
  // Only a 'state_changed' notification has them.
  fromState: string | null;
  toState: string | null;
  // Only a 'reacted' notification has it.
  reactionEmoji: string | null;
  // Only a 'join_request' notification has it: the request to join the workspace.
  joinRequestId: number | null;
  // Only a notification of an extension's kind has them: what it is about.
  extensionId: number | null;
  extensionTitle: string | null;
}

export interface NotificationCursor {
  ts: string;
  id: number;
}

export interface NotificationPage {
  items: Notification[];
  nextCursor: NotificationCursor | null;
}

export interface NotificationFilters {
  types?: AnyNotificationType[];
  from?: string;
  includeRead?: boolean;
  includeSnoozed?: boolean;
}

export type NotificationDeleteScope = 'all' | 'read' | 'read-completed' | 'completed';

// What one inbox lists: a workspace's notifications, with those of its team and workspace
// pages, or those of some projects and of the own pages of some teams.
export type InboxScope = { workspaceId: number } | { projectIds: number[]; teamIds?: number[] };

function scopeQuery(q: URLSearchParams, scope: InboxScope | undefined) {
  if (!scope) return;
  if ('workspaceId' in scope) {
    q.set('workspaceId', String(scope.workspaceId));
    return;
  }
  if (scope.projectIds.length) q.set('projectIds', scope.projectIds.join(','));
  if (scope.teamIds?.length) q.set('teamIds', scope.teamIds.join(','));
}

function scopeBody(scope: InboxScope) {
  if ('workspaceId' in scope) return { workspaceId: scope.workspaceId };
  return {
    projectIds: scope.projectIds.length ? scope.projectIds : undefined,
    teamIds: scope.teamIds?.length ? scope.teamIds : undefined,
  };
}

// Inbox notifications. The list is the session user's own; without a scope it covers every
// workspace. cursor is the JSON-encoded keyset from the previous page.
export const listNotifications = (
  params: {
    cursor?: NotificationCursor | null;
    limit?: number;
    filters?: NotificationFilters;
    scope?: InboxScope;
  } = {},
) => {
  const q = new URLSearchParams();
  scopeQuery(q, params.scope);
  if (params.limit) q.set('limit', String(params.limit));
  if (params.cursor) q.set('cursor', JSON.stringify(params.cursor));
  const f = params.filters ?? {};
  if (f.types?.length) q.set('types', f.types.join(','));
  if (f.from) q.set('from', f.from);
  if (f.includeRead === false) q.set('includeRead', 'false');
  if (f.includeSnoozed) q.set('includeSnoozed', 'true');
  return request<NotificationPage>(`/notifications?${q.toString()}`);
};

// Unread count for a sidebar badge, refetched when the inbox scope moves. Without a scope it
// counts every workspace's.
export const getUnreadCount = (scope?: InboxScope) => {
  const q = new URLSearchParams();
  scopeQuery(q, scope);
  return request<{ unread: number }>(`/notifications/unread?${q.toString()}`);
};

export const setNotificationRead = (id: number, read: boolean) =>
  request<void>(`/notifications/${id}/read`, { method: 'POST', body: JSON.stringify({ read }) });

export const snoozeNotification = (id: number, until: string | null) =>
  request<void>(`/notifications/${id}/snooze`, {
    method: 'POST',
    body: JSON.stringify({ until }),
  });

export const markAllNotificationsRead = (scope: InboxScope, filters: NotificationFilters) =>
  request<{ count: number }>(`/notifications/read-all`, {
    method: 'POST',
    body: JSON.stringify({
      ...scopeBody(scope),
      ...filters,
      includeSnoozed: filters.includeSnoozed ?? false,
    }),
  });

export const deleteNotification = (id: number) =>
  request<void>(`/notifications/${id}`, { method: 'DELETE' });

export const deleteNotifications = (
  which: NotificationDeleteScope,
  scope: InboxScope,
  filters: NotificationFilters,
) => {
  const q = new URLSearchParams({ scope: which });
  scopeQuery(q, scope);
  if (filters.types?.length) q.set('types', filters.types.join(','));
  if (filters.from) q.set('from', filters.from);
  if (filters.includeRead === false) q.set('includeRead', 'false');
  q.set('includeSnoozed', String(filters.includeSnoozed ?? false));
  return request<{ count: number }>(`/notifications?${q.toString()}`, { method: 'DELETE' });
};
