import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

export type TrashKind = 'issue' | 'comment' | 'attachment';

export interface TrashActor {
  id: string;
  name: string;
  image: string | null;
}

export interface TrashItem {
  kind: TrashKind;
  id: string;
  title: string;
  issueIdentifier: string;
  issueTitle: string | null;
  issueId: number;
  subtaskCount: number;
  commentCount: number;
  attachmentCount: number;
  replyCount: number;
  contentType: string | null;
  sizeBytes: number | null;
  parentDeleted: boolean;
  deletedAt: string;
  deletedBy: TrashActor | null;
  canRestore: boolean;
  canDelete: boolean;
}

export interface TrashRestoreResult {
  kind: TrashKind;
  id: string;
  restoredCount: number;
}

export const listTrash = (projectKey: string, params: PageParams, kind?: TrashKind) =>
  request<Page<TrashItem>>(
    `/projects/${encodeURIComponent(projectKey)}/trash${pageQuery(params, { kind })}`,
  );

export const restoreTrashItem = (projectKey: string, kind: TrashKind, id: string) =>
  request<TrashRestoreResult>(
    `/projects/${encodeURIComponent(projectKey)}/trash/${kind}/${encodeURIComponent(id)}/restore`,
    { method: 'POST' },
  );

export const purgeTrashItem = (projectKey: string, kind: TrashKind, id: string) =>
  request<void>(
    `/projects/${encodeURIComponent(projectKey)}/trash/${kind}/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
