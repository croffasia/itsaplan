import { request, uploadFile } from '@/lib/api/core/client';
import type { CommentReaction } from '@/lib/api/endpoints/activity';
import type { ProjectViewer } from '@/lib/api/endpoints/projects';
import type { Permissions } from '@/lib/api/endpoints/roles';

function withDocumentAssetUrl(asset: DocumentAsset): DocumentAsset {
  const match = asset.url.match(
    /^\/documents\/(\d+)\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/raw$/i,
  );
  if (!match) throw new Error('The document asset URL returned by the API is invalid');
  const [, documentId, publicId] = match;
  return { ...asset, url: `/protected-media/documents/${documentId}/assets/${publicId}/raw` };
}

// Which Docs a page is in, as one key: a project's ref, `team:<id>` for a team's own Docs, or
// `workspace:<id>` for the workspace's. Query keys and the Docs screens carry it.
export type DocumentSpaceKey = string;

export interface DocumentSpace {
  workspaceId: number;
  teamId: number | null;
  projectId: number | null;
}

export const teamSpaceKey = (teamId: number): DocumentSpaceKey => `team:${teamId}`;
export const workspaceSpaceKey = (workspaceId: number): DocumentSpaceKey =>
  `workspace:${workspaceId}`;

export type ParsedSpaceKey =
  | { kind: 'project'; ref: string }
  | { kind: 'team'; teamId: number }
  | { kind: 'workspace'; workspaceId: number };

export function parseSpaceKey(key: DocumentSpaceKey): ParsedSpaceKey {
  const [kind, id] = key.split(':');
  if (kind === 'team' && id) return { kind, teamId: Number(id) };
  if (kind === 'workspace' && id) return { kind, workspaceId: Number(id) };
  return { kind: 'project', ref: key };
}

// The key of a page's Docs. `projectRef` names the ref of a project page's project.
export function spaceKeyOf(
  space: DocumentSpace,
  projectRef: (projectId: number) => string,
): DocumentSpaceKey {
  if (space.projectId !== null) return projectRef(space.projectId);
  return space.teamId !== null ? teamSpaceKey(space.teamId) : workspaceSpaceKey(space.workspaceId);
}

function spacePath(key: DocumentSpaceKey): string {
  const space = parseSpaceKey(key);
  if (space.kind === 'team') return `/teams/${space.teamId}/documents`;
  if (space.kind === 'workspace') return `/workspaces/${space.workspaceId}/documents`;
  return `/projects/${encodeURIComponent(space.ref)}/documents`;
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

export interface ProjectDocumentSummary extends DocumentSpace {
  id: number;
  parentId: number | null;
  title: string;
  icon: string | null;
  // An image URL or a gallery gradient name (gradient-1…).
  cover: string | null;
  // The part of a cover image in view: 0 its top edge, 100 its bottom edge.
  coverPosition: number;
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
  archivedByUserId: string | null;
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
  projectId: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  archived: boolean;
  createdAt: string;
  // The issue's source, as on Issue.
  source: string | null;
}

export interface IssueDocumentLink extends DocumentSpace {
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
  cover?: string | null;
  coverPosition?: number;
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
  cover: string | null;
  coverPosition: number;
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

export const listDocuments = (spaceKey: DocumentSpaceKey, q?: string, archived = false) => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (archived) params.set('archived', 'true');
  const suffix = params.size > 0 ? `?${params}` : '';
  return request<ProjectDocumentSummary[]>(`${spacePath(spaceKey)}${suffix}`);
};

export const createDocument = (spaceKey: DocumentSpaceKey, input: NewProjectDocumentInput) =>
  request<ProjectDocument>(spacePath(spaceKey), {
    method: 'POST',
    body: JSON.stringify(input),
  });

// The live pages a work item or an initiative of the project can link: of the project, of its
// team's own Docs and of its workspace's that the caller reads.
export const listLinkableDocuments = (projectKey: string, q: string) =>
  request<ProjectDocumentSummary[]>(
    `/projects/${projectKey}/documents/linkable${q ? `?${new URLSearchParams({ q })}` : ''}`,
  );

export const getDocument = (documentId: number, signal?: AbortSignal) =>
  request<ProjectDocument>(`/documents/${documentId}`, { signal });

export const listDocumentIssueLinks = (documentId: number) =>
  request<DocumentIssueLink[]>(`/documents/${documentId}/issues`);

export const listIssueDocumentLinks = (projectKey: string, issueId: number) =>
  request<IssueDocumentLink[]>(`/projects/${projectKey}/documents/for-issue/${issueId}`);

export const linkDocumentIssue = (documentId: number, issueId: number) =>
  request<DocumentIssueLink>(`/documents/${documentId}/issues`, {
    method: 'POST',
    body: JSON.stringify({ issueId }),
  });

export const unlinkDocumentIssue = (documentId: number, issueId: number) =>
  request<void>(`/documents/${documentId}/issues/${issueId}`, { method: 'DELETE' });

// The pages linked to an initiative in every Docs the user reads. `projectRef` is null for a
// page of a team or of the workspace.
export const listInitiativeDocumentLinksAcross = (initiativeId: number) =>
  request<(IssueDocumentLink & { projectRef: string | null })[]>(
    `/documents/for-initiative/${initiativeId}`,
  );

export const listInitiativeDocumentLinks = (projectKey: string, initiativeId: number) =>
  request<IssueDocumentLink[]>(`/projects/${projectKey}/documents/for-initiative/${initiativeId}`);

export const linkDocumentInitiative = (documentId: number, initiativeId: number) =>
  request<IssueDocumentLink>(`/documents/${documentId}/initiatives`, {
    method: 'POST',
    body: JSON.stringify({ initiativeId }),
  });

export const unlinkDocumentInitiative = (documentId: number, initiativeId: number) =>
  request<void>(`/documents/${documentId}/initiatives/${initiativeId}`, { method: 'DELETE' });

export const updateDocument = (documentId: number, patch: ProjectDocumentPatch) =>
  request<ProjectDocument>(`/documents/${documentId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteDocument = (documentId: number, version: number) =>
  request<void>(`/documents/${documentId}?version=${version}`, { method: 'DELETE' });

export const setDocumentAccess = (
  documentId: number,
  input: { version: number; isPrivate: boolean; memberIds?: string[] },
) =>
  request<ProjectDocument>(`/documents/${documentId}/access`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const transferDocumentOwnership = (
  documentId: number,
  input: { version: number; ownerUserId: string },
) =>
  request<ProjectDocument>(`/documents/${documentId}/ownership`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const listDocumentAccessCandidates = (documentId: number) =>
  request<DocumentAccessCandidate[]>(`/documents/${documentId}/access-candidates`);

export const setDocumentLocked = (documentId: number, version: number, locked: boolean) =>
  request<ProjectDocument>(`/documents/${documentId}/${locked ? 'lock' : 'unlock'}`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });

export const archiveDocument = (documentId: number, version: number) =>
  request<ProjectDocument>(`/documents/${documentId}/archive`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });

// Where a page moves: a project, a team's own Docs, or the workspace's own Docs (neither).
export interface DocumentMoveTarget {
  projectId?: number;
  teamId?: number;
}

export const moveDocument = (
  documentId: number,
  input: DocumentMoveTarget & {
    version: number;
    parentId: number | null;
    previousSiblingId: number | null;
    nextSiblingId: number | null;
  },
) =>
  request<ProjectDocument>(`/documents/${documentId}/move`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

// Where a page is now, for a link made before the page moved.
export interface DocumentLocation extends DocumentSpace {
  workspaceSlug: string;
  teamRef: string | null;
  projectRef: string | null;
}

export const getDocumentLocation = (documentId: number) =>
  request<DocumentLocation>(`/documents/${documentId}/location`);

export const restoreDocument = (documentId: number, version: number) =>
  request<ProjectDocument>(`/documents/${documentId}/restore`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });

export const duplicateDocument = (
  documentId: number,
  input: { version: number; title?: string; parentId?: number | null },
) =>
  request<ProjectDocument>(`/documents/${documentId}/duplicate`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const setDocumentFavorite = (documentId: number, isFavorite: boolean) =>
  request<{ isFavorite: boolean }>(`/documents/${documentId}/preferences`, {
    method: 'PATCH',
    body: JSON.stringify({ isFavorite }),
  });

// The pinned pages a pinned page goes right after and right before.
export interface DocumentPinPlacement {
  afterId?: number;
  beforeId?: number;
}

export const setDocumentPinned = (
  documentId: number,
  isPinned: boolean,
  placement: DocumentPinPlacement = {},
) =>
  request<{ isPinned: boolean }>(`/documents/${documentId}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ isPinned, ...placement }),
  });

export const listDocumentRevisions = (documentId: number) =>
  request<ProjectDocumentRevisionSummary[]>(`/documents/${documentId}/revisions`);

export const getDocumentRevision = (documentId: number, revisionId: number) =>
  request<ProjectDocumentRevision>(`/documents/${documentId}/revisions/${revisionId}`);

export interface DocumentVersionSnapshot {
  version: number;
  title: string;
  contentJson: Record<string, unknown>;
  createdAt: string;
}

export interface DocumentEditorPerson {
  id: string;
  name: string;
  image: string | null;
}

export interface DocumentComparison {
  from: DocumentVersionSnapshot;
  to: DocumentVersionSnapshot;
  editors: DocumentEditorPerson[];
}

// What others saved since the viewer last had the page open; null on a first visit and when
// nobody else did.
export interface DocumentVisit {
  unseen: { from: number; editors: DocumentEditorPerson[] } | null;
}

// `to` left out compares with the current version.
export const compareDocumentVersions = (documentId: number, from: number, to?: number) =>
  request<DocumentComparison>(
    `/documents/${documentId}/changes?${new URLSearchParams({ from: String(from), ...(to ? { to: String(to) } : {}) })}`,
  );

export const visitDocument = (documentId: number) =>
  request<DocumentVisit>(`/documents/${documentId}/visit`, { method: 'POST' });

export const restoreDocumentRevision = (documentId: number, revisionId: number, version: number) =>
  request<ProjectDocument>(`/documents/${documentId}/revisions/${revisionId}/restore`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });

export const listDocumentAssets = (documentId: number) =>
  request<DocumentAsset[]>(`/documents/${documentId}/assets`).then((assets) =>
    assets.map(withDocumentAssetUrl),
  );

export const uploadDocumentAsset = (documentId: number, file: File) =>
  uploadFile<DocumentAsset>(`/documents/${documentId}/assets`, 'POST', file).then(
    withDocumentAssetUrl,
  );

export const deleteDocumentAsset = (documentId: number, publicId: string) =>
  request<void>(`/documents/${documentId}/assets/${encodeURIComponent(publicId)}`, {
    method: 'DELETE',
  });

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
  reactions: CommentReaction[];
}

export const openDocumentSession = (documentId: number) =>
  request<DocumentSession>(`/documents/${documentId}/session`, { method: 'POST' });
export const getDocumentChanges = (documentId: number, epoch: string, version: number) =>
  request<DocumentChanges>(
    `/documents/${documentId}/steps?epoch=${encodeURIComponent(epoch)}&version=${version}`,
  );
export interface DocumentSaveResult {
  version: number;
  title: string;
  updatedAt: string;
  updatedByUserId: string | null;
}
export const saveDocumentChanges = (
  documentId: number,
  input: {
    epoch: string;
    version: number;
    clientId: string;
    steps: Record<string, unknown>[];
    content: string;
  },
) =>
  request<DocumentSaveResult>(`/documents/${documentId}/steps`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const listDocumentComments = (documentId: number) =>
  request<DocumentComment[]>(`/documents/${documentId}/comments`);
export const addDocumentComment = (
  documentId: number,
  input: {
    body: string;
    parentId?: string;
    quote?: string;
    from?: number;
    to?: number;
    // Required to start a thread on selected text.
    version?: number;
  },
) =>
  request<{ id: string }>(`/documents/${documentId}/comments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const updateDocumentComment = (
  documentId: number,
  commentId: string,
  input: { body?: string; resolved?: boolean },
) =>
  request<{ ok: boolean }>(`/documents/${documentId}/comments/${commentId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

// The first comment of a thread takes its replies with it.
export const deleteDocumentComment = (documentId: number, commentId: string) =>
  request<void>(`/documents/${documentId}/comments/${commentId}`, { method: 'DELETE' });

export const addDocumentCommentReaction = (documentId: number, commentId: string, emoji: string) =>
  request<CommentReaction[]>(`/documents/${documentId}/comments/${commentId}/reactions`, {
    method: 'POST',
    body: JSON.stringify({ emoji }),
  });

export const removeDocumentCommentReaction = (
  documentId: number,
  commentId: string,
  emoji: string,
) =>
  request<void>(
    `/documents/${documentId}/comments/${commentId}/reactions/${encodeURIComponent(emoji)}`,
    { method: 'DELETE' },
  );

// An open thread that waits for the caller, shown by its last message. `kind` is 'mention'
// when that message mentions the caller.
export interface DocumentThreadForYou extends DocumentSpace {
  threadId: string;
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

export interface DocumentRights {
  read: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

// What the Docs of a workspace's Home show for one space before its tree is opened. `documents`
// holds the pinned pages with the pages right under them, the opened pages and the pages updated
// last, with the pages above them. `manage` runs the space. A project space also carries the
// caller's place in the project and its role matrix.
export interface SpaceDocuments extends DocumentSpace {
  rights: DocumentRights;
  manage: boolean;
  viewer: ProjectViewer | null;
  permissions: Permissions | null;
  // The space holds a page the caller sees that is not archived.
  hasPages: boolean;
  documents: ProjectDocumentSummary[];
  forYou: DocumentThreadForYou[];
}

function homeQuery(projectIds: number[], extra: Record<string, string>) {
  const params = new URLSearchParams(extra);
  if (projectIds.length > 0) params.set('projects', projectIds.join(','));
  return params.size > 0 ? `?${params}` : '';
}

export const listWorkspaceDocuments = (
  workspaceId: number,
  projectIds: number[],
  opened: number[],
) =>
  request<SpaceDocuments[]>(
    `/workspaces/${workspaceId}/documents/home${homeQuery(
      projectIds,
      opened.length > 0 ? { opened: opened.join(',') } : {},
    )}`,
  );

// Every live page there without q. `linkable` keeps those the caller may link to an initiative.
export const searchWorkspaceDocuments = (
  workspaceId: number,
  projectIds: number[],
  q: string,
  linkable = false,
) =>
  request<ProjectDocumentSummary[]>(
    `/workspaces/${workspaceId}/documents/search${homeQuery(projectIds, {
      ...(q ? { q } : {}),
      ...(linkable ? { linkable: 'true' } : {}),
    })}`,
  );

// Who edits a team's own Docs or the workspace's besides their admins, with the people who may be
// picked. `manage` is whether the caller may change it.
export interface DocumentSpaceSettings {
  editors: 'everyone' | 'selected';
  editorIds: string[];
  rights: DocumentRights;
  manage: boolean;
  sharingEnabled: boolean;
  people: DocumentAccessCandidate[];
}

export const getDocumentSpaceSettings = (spaceKey: DocumentSpaceKey) =>
  request<DocumentSpaceSettings>(`${spacePath(spaceKey)}/settings`);

export const updateDocumentSpaceSettings = (
  spaceKey: DocumentSpaceKey,
  input: { editors: 'everyone' | 'selected'; editorIds?: string[] },
) =>
  request<DocumentSpaceSettings>(`${spacePath(spaceKey)}/settings`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
