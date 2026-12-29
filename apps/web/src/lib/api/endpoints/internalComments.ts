import { request } from '@/lib/api/core/client';

export interface InternalComment {
  id: number;
  body: string;
  authorId: string | null;
  authorName: string;
  createdAt: string;
  updatedAt: string | null;
}

interface Target {
  projectId: number;
  issueId: number;
}

function path({ issueId, projectId }: Target, commentId?: number) {
  const suffix = commentId === undefined ? '' : '/' + commentId;
  return `/issues/${issueId}/internal-comments${suffix}?projectId=${projectId}`;
}

export function listInternalComments(target: Target, before: number | null, signal: AbortSignal) {
  const cursor = before == null ? '' : '&before=' + before;
  return request<{ items: InternalComment[]; rev: string }>(path(target) + cursor, { signal });
}

export function saveInternalComment(target: Target, body: string, commentId?: number) {
  return request<InternalComment>(path(target, commentId), {
    method: commentId === undefined ? 'POST' : 'PATCH',
    body: JSON.stringify({ body }),
  });
}

export function deleteInternalComment(target: Target, commentId: number) {
  return request<void>(path(target, commentId), { method: 'DELETE' });
}
