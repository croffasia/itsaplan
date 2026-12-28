import { request } from '@/lib/api/core/client';

// A workspace the signed-in person may ask to join.
export interface JoinableWorkspace {
  id: number;
  name: string;
  color: string | null;
  image: string | null;
  // Whether they already asked.
  requested: boolean;
}

// The suggestions, or the matches of a search. total counts every workspace the person may ask
// to join, listed or not.
export interface JoinableWorkspaceList {
  items: JoinableWorkspace[];
  total: number;
}

export type JoinRequestStatus = 'pending' | 'accepted' | 'declined';

// A request to join a workspace, as the person who answers it sees it. project and roleName are
// what accepting granted.
export interface JoinRequest {
  id: number;
  status: JoinRequestStatus;
  createdAt: string;
  respondedAt: string | null;
  workspaceId: number;
  workspaceName: string;
  workspaceSlug: string;
  requester: {
    id: string;
    name: string;
    email: string;
    image: string | null;
    emailVerified: boolean;
    createdAt: string;
  };
  respondedByName: string | null;
  respondedByImage: string | null;
  project: { id: number; key: string; name: string } | null;
  roleName: string | null;
}

export const listJoinableWorkspaces = (search: string) =>
  request<JoinableWorkspaceList>(
    `/join-requests/workspaces${search ? `?search=${encodeURIComponent(search)}` : ''}`,
  );

// The requests filed: a workspace asked before is not among them.
export const createJoinRequests = (workspaceIds: number[]) =>
  request<{ id: number; workspaceId: number }[]>('/join-requests', {
    method: 'POST',
    body: JSON.stringify({ workspaceIds }),
  });

export const getJoinRequest = (id: number) => request<JoinRequest>(`/join-requests/${id}`);

export const acceptJoinRequest = (id: number, body: { projectId: number; roleId?: number }) =>
  request<JoinRequest>(`/join-requests/${id}/accept`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const declineJoinRequest = (id: number) =>
  request<JoinRequest>(`/join-requests/${id}/decline`, { method: 'POST' });

export const reopenJoinRequest = (id: number) =>
  request<JoinRequest>(`/join-requests/${id}/reopen`, { method: 'POST' });
