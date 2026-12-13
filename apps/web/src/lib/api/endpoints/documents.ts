import { request, uploadFile } from '@/lib/api/core/client';
import type { ProjectViewer } from '@/lib/api/endpoints/projects';
import type { Permissions } from '@/lib/api/endpoints/roles';

function withDocumentAssetUrl(asset: DocumentAsset): DocumentAsset {
  const match = asset.url.match(
    /^\/projects\/([^/]+)\/documents\/(\d+)\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/raw$/i,
  );
  if (!match) throw new Error('The document asset URL returned by the API is invalid');
  const [, encodedProjectKey, documentId, publicId] = match;
  return {
    ...asset,
    url: `/protected-media/projects/${encodeURIComponent(decodeURIComponent(encodedProjectKey))}/documents/${documentId}/assets/${publicId}/raw`,
  };
}

// Who sees a page: the project, its owner alone, or its owner and the members it is
// shared with.
export type DocumentVisibility = 'public' | 'private' | 'restricted';

// Someone a private page can be shared with. `canAccess` false means their role
// cannot read Docs at all, so the API rejects sharing with them.
export interface DocumentAccessCandidate {
  userId: string;
  name: string;
  image: string | null;
  kind: 'member' | 'agent';
  canAccess: boolean;
}

export interface ProjectDocumentSummary {
  id: number;
  projectId: number;
  parentId: number | null;
  title: string;
  icon: string | null;
  metadata: Record<string, unknown>;
  fullWidth: boolean;
  isPrivate: boolean;
  visibility: DocumentVisibility;
  isLocked: boolean;
  isPinned: boolean;
  // The place of a pinned page on the Docs home, lowest first. Null when it is not pinned.
  pinPosition: number | null;
  isFavorite: boolean;
  archivedAt: string | null;
  position: number;
  version: number;
  ownerUserId: string | null;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDocument extends ProjectDocumentSummary {
  // The members a private page is shared with, its owner left out.
  memberIds: string[];
  content: string;
  contentJson: Record<string, unknown> | null;
  shareToken: string | null;
  shareExpiresAt: string | null;
  shareIncludeChildren: boolean;
  shareIncludeIssues: boolean;
  // Both count pages hidden from the reader: a change of access reaches them too.
  hasSubpages: boolean;
  accessFromParent: boolean;
}

export interface DocumentIssueLink {
  issueId: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  archived: boolean;
  createdAt: string;
  // The issue's source, as on Issue.
  source: string | null;
}

export interface IssueDocumentLink {
  documentId: number;
  title: string;
  icon: string | null;
  isPrivate: boolean;
  archived: boolean;
  createdAt: string;
}

export interface NewProjectDocumentInput {
  title?: string;
  content?: string;
  contentJson?: Record<string, unknown> | null;
  icon?: string | null;
  metadata?: Record<string, unknown>;
  isPrivate?: boolean;
  parentId?: number | null;
}

export interface ProjectDocumentPatch {
  version: number;
  title?: string;
  content?: string;
  contentJson?: Record<string, unknown> | null;
  icon?: string | null;
  metadata?: Record<string, unknown>;
  parentId?: number | null;
  position?: number;
  previousSiblingId?: number | null;
  nextSiblingId?: number | null;
}

export interface ProjectDocumentRevisionSummary {
  id: number;
  documentId: number;
  version: number;
  title: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface ProjectDocumentRevision extends ProjectDocumentRevisionSummary {
  parentId: number | null;
  content: string;
  contentJson: Record<string, unknown> | null;
  icon: string | null;
  metadata: Record<string, unknown>;
  fullWidth: boolean;
  isPrivate: boolean;
  isLocked: boolean;
  archivedAt: string | null;
  position: number;
}

export interface DocumentAsset {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUserId: string | null;
  createdAt: string;
  url: string;
}

export const listDocuments = (projectKey: string, q?: string, archived = false) => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (archived) params.set('archived', 'true');
  const suffix = params.size > 0 ? `?${params}` : '';
  return request<ProjectDocumentSummary[]>(`/projects/${projectKey}/documents${suffix}`);
};

export const getDocument = (projectKey: string, documentId: number, signal?: AbortSignal) =>
  request<ProjectDocument>(`/projects/${encodeURIComponent(projectKey)}/documents/${documentId}`, {
    signal,
  });

export const listDocumentIssueLinks = (projectKey: string, documentId: number) =>
  request<DocumentIssueLink[]>(`/projects/${projectKey}/documents/${documentId}/issues`);

export const listIssueDocumentLinks = (projectKey: string, issueId: number) =>
  request<IssueDocumentLink[]>(`/projects/${projectKey}/documents/for-issue/${issueId}`);

export const linkDocumentIssue = (projectKey: string, documentId: number, issueId: number) =>
  request<DocumentIssueLink>(`/projects/${projectKey}/documents/${documentId}/issues`, {
    method: 'POST',
    body: JSON.stringify({ issueId }),
  });

export const unlinkDocumentIssue = (projectKey: string, documentId: number, issueId: number) =>
  request<void>(`/projects/${projectKey}/documents/${documentId}/issues/${issueId}`, {
    method: 'DELETE',
  });

// The pages linked to an initiative in every project where the user reads Docs.
export const listInitiativeDocumentLinksAcross = (initiativeId: number) =>
  request<(IssueDocumentLink & { projectRef: string })[]>(
    `/documents/for-initiative/${initiativeId}`,
  );

export const listInitiativeDocumentLinks = (projectKey: string, initiativeId: number) =>
  request<IssueDocumentLink[]>(`/projects/${projectKey}/documents/for-initiative/${initiativeId}`);

export const linkDocumentInitiative = (
  projectKey: string,
  documentId: number,
  initiativeId: number,
) =>
  request<IssueDocumentLink>(`/projects/${projectKey}/documents/${documentId}/initiatives`, {
    method: 'POST',
    body: JSON.stringify({ initiativeId }),
  });

export const unlinkDocumentInitiative = (
  projectKey: string,
  documentId: number,
  initiativeId: number,
) =>
  request<void>(`/projects/${projectKey}/documents/${documentId}/initiatives/${initiativeId}`, {
    method: 'DELETE',
  });

export const createDocument = (projectKey: string, input: NewProjectDocumentInput) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateDocument = (
  projectKey: string,
  documentId: number,
  patch: ProjectDocumentPatch,
) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteDocument = (projectKey: string, documentId: number, version: number) =>
  request<void>(`/projects/${projectKey}/documents/${documentId}?version=${version}`, {
    method: 'DELETE',
  });

export const setDocumentAccess = (
  projectKey: string,
  documentId: number,
  input: { version: number; isPrivate: boolean; memberIds?: string[] },
) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}/access`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const transferDocumentOwnership = (
  projectKey: string,
  documentId: number,
  input: { version: number; ownerUserId: string },
) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}/ownership`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const listDocumentAccessCandidates = (projectKey: string) =>
  request<DocumentAccessCandidate[]>(`/projects/${projectKey}/documents/access-candidates`);

export const setDocumentLocked = (
  projectKey: string,
  documentId: number,
  version: number,
  locked: boolean,
) =>
  request<ProjectDocument>(
    `/projects/${projectKey}/documents/${documentId}/${locked ? 'lock' : 'unlock'}`,
    { method: 'POST', body: JSON.stringify({ version }) },
  );

export const archiveDocument = (projectKey: string, documentId: number, version: number) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}/archive`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });

export const moveDocumentToProject = (
  projectKey: string,
  documentId: number,
  input: {
    version: number;
    projectId: number;
    parentId: number | null;
    previousSiblingId: number | null;
    nextSiblingId: number | null;
  },
) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}/move`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

// The project that holds a page now, for a link made before the page moved.
export const getDocumentLocation = (documentId: number) =>
  request<{ projectRef: string }>(`/documents/${documentId}/location`);

export const restoreDocument = (projectKey: string, documentId: number, version: number) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}/restore`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });

export const duplicateDocument = (
  projectKey: string,
  documentId: number,
  input: { version: number; title?: string; parentId?: number | null },
) =>
  request<ProjectDocument>(`/projects/${projectKey}/documents/${documentId}/duplicate`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const setDocumentFavorite = (projectKey: string, documentId: number, isFavorite: boolean) =>
  request<{ isFavorite: boolean }>(`/projects/${projectKey}/documents/${documentId}/preferences`, {
    method: 'PATCH',
    body: JSON.stringify({ isFavorite }),
  });

// The pinned pages a pinned page goes right after and right before.
export interface DocumentPinPlacement {
  afterId?: number;
  beforeId?: number;
}

export const setDocumentPinned = (
  projectKey: string,
  documentId: number,
  isPinned: boolean,
  placement: DocumentPinPlacement = {},
) =>
  request<{ isPinned: boolean }>(`/projects/${projectKey}/documents/${documentId}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ isPinned, ...placement }),
  });

export const listDocumentRevisions = (projectKey: string, documentId: number) =>
  request<ProjectDocumentRevisionSummary[]>(
    `/projects/${projectKey}/documents/${documentId}/revisions`,
  );

export const getDocumentRevision = (projectKey: string, documentId: number, revisionId: number) =>
  request<ProjectDocumentRevision>(
    `/projects/${projectKey}/documents/${documentId}/revisions/${revisionId}`,
  );

export const restoreDocumentRevision = (
  projectKey: string,
  documentId: number,
  revisionId: number,
  version: number,
) =>
  request<ProjectDocument>(
    `/projects/${projectKey}/documents/${documentId}/revisions/${revisionId}/restore`,
    { method: 'POST', body: JSON.stringify({ version }) },
  );

export const listDocumentAssets = (projectKey: string, documentId: number) =>
  request<DocumentAsset[]>(`/projects/${projectKey}/documents/${documentId}/assets`).then(
    (assets) => assets.map(withDocumentAssetUrl),
  );

export const uploadDocumentAsset = (projectKey: string, documentId: number, file: File) =>
  uploadFile<DocumentAsset>(
    `/projects/${projectKey}/documents/${documentId}/assets`,
    'POST',
    file,
  ).then(withDocumentAssetUrl);

export const deleteDocumentAsset = (projectKey: string, documentId: number, publicId: string) =>
  request<void>(
    `/projects/${projectKey}/documents/${documentId}/assets/${encodeURIComponent(publicId)}`,
    { method: 'DELETE' },
  );

export interface DocumentSession {
  documentId: number;
  epoch: string;
  version: number;
  contentJson: Record<string, unknown>;
}
export interface DocumentChanges {
  epoch: string;
  version: number;
  documentVersion: number;
  hasMore: boolean;
  steps: { clientId: string; step: Record<string, unknown> }[];
}
export interface DocumentComment {
  documentVersion: number;
  id: string;
  documentId: number;
  parentId: string | null;
  authorId: string | null;
  authorName: string | null;
  body: string;
  quote: string;
  from: number | null;
  to: number | null;
  orphaned: boolean;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export const openDocumentSession = (projectKey: string, documentId: number) =>
  request<DocumentSession>(`/projects/${projectKey}/documents/${documentId}/session`, {
    method: 'POST',
  });
export const getDocumentChanges = (
  projectKey: string,
  documentId: number,
  epoch: string,
  version: number,
) =>
  request<DocumentChanges>(
    `/projects/${projectKey}/documents/${documentId}/steps?epoch=${encodeURIComponent(epoch)}&version=${version}`,
  );
export interface DocumentSaveResult {
  version: number;
  title: string;
  updatedAt: string;
  updatedByUserId: string | null;
}
export const saveDocumentChanges = (
  projectKey: string,
  documentId: number,
  input: {
    epoch: string;
    version: number;
    clientId: string;
    steps: Record<string, unknown>[];
    content: string;
  },
) =>
  request<DocumentSaveResult>(`/projects/${projectKey}/documents/${documentId}/steps`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const listDocumentComments = (projectKey: string, documentId: number) =>
  request<DocumentComment[]>(`/projects/${projectKey}/documents/${documentId}/comments`);
export const addDocumentComment = (
  projectKey: string,
  documentId: number,
  input: {
    body: string;
    parentId?: string;
    quote?: string;
    from?: number;
    to?: number;
    version: number;
  },
) =>
  request<{ id: string }>(`/projects/${projectKey}/documents/${documentId}/comments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const updateDocumentComment = (
  projectKey: string,
  documentId: number,
  commentId: string,
  input: { body?: string; resolved?: boolean },
) =>
  request<{ ok: boolean }>(
    `/projects/${projectKey}/documents/${documentId}/comments/${commentId}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );

// An open thread that waits for the caller, shown by its last message. `kind` is 'mention'
// when that message mentions the caller.
export interface DocumentThreadForYou {
  threadId: string;
  projectId: number;
  documentId: number;
  documentTitle: string;
  documentIcon: string | null;
  authorId: string | null;
  authorName: string | null;
  authorImage: string | null;
  body: string;
  kind: 'mention' | 'reply';
  createdAt: string;
}

export const listDocumentThreadsForYou = (projectKey: string) =>
  request<DocumentThreadForYou[]>(`/projects/${encodeURIComponent(projectKey)}/documents/for-you`);

// What the Docs of a workspace's Home show for a project before its tree is opened. `documents`
// holds the pinned pages with the pages right under them, the favorites, the opened pages and the
// pages updated last, with the pages above them.
export interface ProjectDocuments {
  projectId: number;
  viewer: ProjectViewer;
  permissions: Permissions;
  documents: ProjectDocumentSummary[];
  forYou: DocumentThreadForYou[];
}

export const listProjectsDocuments = (ids: number[], opened: number[]) =>
  request<ProjectDocuments[]>(
    `/projects/documents?ids=${ids.join(',')}${opened.length > 0 ? `&opened=${opened.join(',')}` : ''}`,
  );

export const searchProjectsDocuments = (ids: number[], q: string) =>
  request<ProjectDocumentSummary[]>(
    `/projects/documents/search?ids=${ids.join(',')}&q=${encodeURIComponent(q)}`,
  );
