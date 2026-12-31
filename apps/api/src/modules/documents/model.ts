import { t } from 'elysia';
import { AttachmentContent, ViewAttachmentsResponse } from '#modules/attachments/model';
import { CommentReactionResponse, IssueSource, reactionEmoji } from '#modules/issues/model';
import { ViewerResponse } from '#modules/projects/model';
import { PermissionMatrixSchema } from '#shared/permissions';

export const documentParams = t.Object({ documentId: t.Numeric() });

export const documentRevisionParams = t.Object({
  documentId: t.Numeric(),
  revisionId: t.Numeric(),
});

export const documentAssetParams = t.Object({
  documentId: t.Numeric(),
  publicId: t.String({
    format: 'uuid',
    description: 'Asset id from list_document_assets or from its url in the document text.',
  }),
});

const spaceColumns = {
  workspaceId: t.Number(),
  teamId: t.Nullable(t.Number({ description: 'The team of a team page or of a project page.' })),
  projectId: t.Nullable(
    t.Number({ description: 'null for a page of a team or of the workspace.' }),
  ),
};

const DocumentSummaryResponse = t.Object({
  id: t.Number(),
  ...spaceColumns,
  parentId: t.Nullable(t.Number()),
  title: t.String(),
  icon: t.Nullable(t.String()),
  cover: t.Nullable(t.String()),
  coverPosition: t.Number(),
  metadata: t.Record(t.String(), t.Any()),
  fullWidth: t.Boolean(),
  isPrivate: t.Boolean(),
  visibility: t.Union([t.Literal('public'), t.Literal('private'), t.Literal('restricted')]),
  isLocked: t.Boolean(),
  isPinned: t.Boolean({
    description: 'Shown on the Docs home to everyone in the project.',
  }),
  pinPosition: t.Nullable(
    t.Number({ description: 'The place of a pinned page on the Docs home, lowest first.' }),
  ),
  isFavorite: t.Boolean(),
  archivedAt: t.Nullable(t.String()),
  archivedByUserId: t.Nullable(t.String({ description: 'Who archived the page.' })),
  position: t.Number(),
  version: t.Number(),
  ownerUserId: t.Nullable(t.String()),
  createdByUserId: t.Nullable(t.String()),
  updatedByUserId: t.Nullable(t.String()),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const DocumentResponse = t.Composite([
  DocumentSummaryResponse,
  t.Object({
    memberIds: t.Array(t.String()),
    content: t.String(),
    contentJson: t.Nullable(t.Record(t.String(), t.Any())),
    shareToken: t.Nullable(t.String()),
    shareExpiresAt: t.Nullable(t.String()),
    shareIncludeChildren: t.Boolean(),
    shareIncludeIssues: t.Boolean(),
    hasSubpages: t.Boolean({
      description: 'Whether the page has subpages, those hidden from the caller included.',
    }),
    accessFromParent: t.Boolean({
      description:
        'Whether the page takes its access from its parent page, which the caller may not see. Its own access cannot be changed then.',
    }),
  }),
]);

export const DocumentSummaryListResponse = t.Array(DocumentSummaryResponse);

const projectsOfHome = t.Optional(
  t.String({
    pattern: '^\\d+(,\\d+)*$',
    description: 'Comma-separated ids of the projects whose pages to show.',
  }),
);

export const documentsHomeQuery = t.Object({
  projects: projectsOfHome,
  opened: t.Optional(
    t.String({
      pattern: '^\\d+(,\\d+)*$',
      description: 'Comma-separated ids of the pages the caller opened last.',
    }),
  ),
});

export const documentsSearchQuery = t.Object({
  projects: projectsOfHome,
  q: t.Optional(t.String({ maxLength: 200 })),
  linkable: t.Optional(
    t.Union([t.Literal('true'), t.Literal('false')], {
      description:
        "'true' keeps the pages you may link to an initiative: those you edit in team and " +
        'workspace Docs, and in projects with initiatives on, those you edit when you also edit ' +
        'initiatives.',
    }),
  ),
});

export const linkableDocumentsQuery = t.Object({
  q: t.Optional(t.String({ maxLength: 200 })),
});

export const listDocumentsQuery = t.Object({
  q: t.Optional(t.String({ maxLength: 200 })),
  archived: t.Optional(
    t.Union([t.Literal('true'), t.Literal('false')], {
      description: "'true' lists archived documents instead of active ones.",
    }),
  ),
});

const documentFields = {
  title: t.Optional(t.String({ maxLength: 255 })),
  content: t.Optional(t.String({ maxLength: 250_000 })),
  contentJson: t.Optional(t.Nullable(t.Record(t.String(), t.Any()))),
  icon: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
  cover: t.Optional(
    t.Nullable(
      t.String({
        maxLength: 4096,
        description:
          'The banner above the title: an http(s) image URL, the embedUrl of a file from ' +
          'add_document_asset, or a gallery gradient, gradient-1 to gradient-8. null removes it.',
      }),
    ),
  ),
  coverPosition: t.Optional(
    t.Integer({
      minimum: 0,
      maximum: 100,
      description:
        'The part of a cover image in view, from 0 (its top edge) to 100 (its bottom edge).',
    }),
  ),
  metadata: t.Optional(t.Record(t.String(), t.Any())),
  fullWidth: t.Optional(t.Boolean()),
};

export const createDocumentBody = t.Object({
  ...documentFields,
  parentId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  isPrivate: t.Optional(t.Boolean()),
});

export const updateDocumentBody = t.Object({
  version: t.Integer({ minimum: 1 }),
  ...documentFields,
  parentId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  position: t.Optional(t.Number()),
  previousSiblingId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  nextSiblingId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
});

export const documentVersionBody = t.Object({
  version: t.Integer({ minimum: 1 }),
});

export const moveDocumentBody = t.Object({
  version: t.Integer({ minimum: 1 }),
  projectId: t.Optional(t.Integer({ minimum: 1, description: 'The project to move the page to.' })),
  teamId: t.Optional(
    t.Integer({
      minimum: 1,
      description:
        "The team whose own Docs take the page. Leave out projectId and teamId for the workspace's own Docs.",
    }),
  ),
  parentId: t.Nullable(t.Integer({ minimum: 1 })),
  previousSiblingId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
  nextSiblingId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
});

export const DocumentLocationResponse = t.Object({
  ...spaceColumns,
  workspaceSlug: t.String(),
  teamRef: t.Nullable(t.String()),
  projectRef: t.Nullable(t.String()),
});

const editorsMode = t.Union([t.Literal('everyone'), t.Literal('selected')]);

const documentRights = t.Object({
  read: t.Boolean(),
  create: t.Boolean(),
  edit: t.Boolean(),
  delete: t.Boolean(),
});

// Who edits a team's own Docs or the workspace's: its admins always, the rest as `editors` says.
export const documentSpaceSettingsBody = t.Object({
  editors: editorsMode,
  editorIds: t.Optional(
    t.Array(t.String(), {
      description:
        'Who edits when editors is "selected". It replaces the list, which is kept while ' +
        'editors is "everyone". Left out, the list stays.',
    }),
  ),
});

export const documentAccessBody = t.Object({
  version: t.Integer({ minimum: 1 }),
  isPrivate: t.Boolean(),
  memberIds: t.Optional(
    t.Array(t.String(), {
      description:
        'User ids of the people who read these Docs that a private document is shared with. ' +
        'It replaces the list. Leave it out to keep the list.',
    }),
  ),
});

const DocumentAccessCandidateResponse = t.Object({
  userId: t.String(),
  name: t.String(),
  image: t.Nullable(t.String()),
  kind: t.Union([t.Literal('member'), t.Literal('agent')]),
  canAccess: t.Boolean(),
});

export const DocumentAccessCandidateListResponse = t.Array(DocumentAccessCandidateResponse);

export const DocumentSpaceSettingsResponse = t.Object({
  editors: editorsMode,
  editorIds: t.Array(t.String(), {
    description: 'The chosen editors. The list is kept while editors is "everyone".',
  }),
  rights: documentRights,
  manage: t.Boolean({
    description: 'Whether the caller runs these Docs and may change who edits.',
  }),
  sharingEnabled: t.Boolean({ description: 'Whether a page of these Docs may get a public link.' }),
  people: t.Array(DocumentAccessCandidateResponse, {
    description:
      "The people who may be picked as editors: the team's members, or for the workspace's " +
      'Docs the members of its teams.',
  }),
});

export const documentOwnershipBody = t.Object({
  version: t.Integer({ minimum: 1 }),
  ownerUserId: t.String({ minLength: 1 }),
});

export const duplicateDocumentBody = t.Object({
  version: t.Integer({ minimum: 1 }),
  title: t.Optional(t.String({ maxLength: 255 })),
  parentId: t.Optional(t.Nullable(t.Integer({ minimum: 1 }))),
});

export const updateDocumentPreferenceBody = t.Object({
  isFavorite: t.Boolean(),
});

export const DocumentPreferenceResponse = t.Object({ isFavorite: t.Boolean() });

export const documentPinBody = t.Object({
  isPinned: t.Boolean(),
  afterId: t.Optional(
    t.Integer({ minimum: 1, description: 'The pinned page to put this page right after.' }),
  ),
  beforeId: t.Optional(
    t.Integer({ minimum: 1, description: 'The pinned page to put this page right before.' }),
  ),
});

export const DocumentPinResponse = t.Object({ isPinned: t.Boolean() });

export const documentIssueParams = t.Object({
  documentId: t.Numeric(),
  issueId: t.Numeric(),
});

export const issueDocumentsParams = t.Object({
  projectKey: t.String(),
  issueId: t.Numeric(),
});

export const linkDocumentIssueBody = t.Object({
  issueId: t.Integer({ minimum: 1 }),
});

export const documentInitiativeParams = t.Object({
  documentId: t.Numeric(),
  initiativeId: t.Numeric(),
});

export const initiativeDocumentsParams = t.Object({
  projectKey: t.String(),
  initiativeId: t.Numeric(),
});

export const initiativeDocumentsAcrossParams = t.Object({ initiativeId: t.Numeric() });

export const linkDocumentInitiativeBody = t.Object({
  initiativeId: t.Integer({ minimum: 1 }),
});

export const DocumentIssueLinkResponse = t.Object({
  issueId: t.Number(),
  projectId: t.Number(),
  sequenceNumber: t.Number(),
  identifier: t.String(),
  title: t.String(),
  archived: t.Boolean(),
  createdAt: t.String(),
  source: IssueSource,
});

export const DocumentIssueLinkListResponse = t.Array(DocumentIssueLinkResponse);

export const IssueDocumentLinkResponse = t.Object({
  documentId: t.Number(),
  ...spaceColumns,
  title: t.String(),
  icon: t.Nullable(t.String()),
  isPrivate: t.Boolean(),
  archived: t.Boolean(),
  createdAt: t.String(),
});

export const IssueDocumentLinkListResponse = t.Array(IssueDocumentLinkResponse);

export const InitiativeDocumentLinkListResponse = t.Array(
  t.Object({ ...IssueDocumentLinkResponse.properties, projectRef: t.Nullable(t.String()) }),
);

export const DocumentInitiativeLinkListResponse = t.Array(
  t.Object({
    initiativeId: t.Number(),
    title: t.String(),
    createdAt: t.String(),
  }),
);

const DocumentRevisionSummaryResponse = t.Object({
  id: t.Number(),
  documentId: t.Number(),
  version: t.Number(),
  title: t.String(),
  createdByUserId: t.Nullable(t.String()),
  createdAt: t.String(),
});

export const DocumentRevisionResponse = t.Composite([
  DocumentRevisionSummaryResponse,
  t.Object({
    parentId: t.Nullable(t.Number()),
    content: t.String(),
    contentJson: t.Nullable(t.Record(t.String(), t.Any())),
    icon: t.Nullable(t.String()),
    cover: t.Nullable(t.String()),
    coverPosition: t.Number(),
    metadata: t.Record(t.String(), t.Any()),
    fullWidth: t.Boolean(),
    isPrivate: t.Boolean(),
    isLocked: t.Boolean(),
    archivedAt: t.Nullable(t.String()),
    position: t.Number(),
  }),
]);

export const DocumentRevisionListResponse = t.Array(DocumentRevisionSummaryResponse);

export const documentChangesQuery = t.Object({
  from: t.Numeric({ minimum: 1 }),
  // The current version when left out.
  to: t.Optional(t.Numeric({ minimum: 1 })),
});

const DocumentVersionResponse = t.Object({
  version: t.Number(),
  title: t.String(),
  contentJson: t.Record(t.String(), t.Any()),
  createdAt: t.String(),
});

const DocumentEditorResponse = t.Object({
  id: t.String(),
  name: t.String(),
  image: t.Nullable(t.String()),
});

export const DocumentChangesResponse = t.Object({
  from: DocumentVersionResponse,
  to: DocumentVersionResponse,
  editors: t.Array(DocumentEditorResponse),
});

export const DocumentVisitResponse = t.Object({
  // What others saved since the viewer last had the page open. Null on a first visit and when
  // nobody else saved a version since.
  unseen: t.Nullable(t.Object({ from: t.Number(), editors: t.Array(DocumentEditorResponse) })),
});

export const DocumentExportResponse = t.Object({
  filename: t.String(),
  mimeType: t.Literal('text/markdown'),
  content: t.String(),
  version: t.Number(),
  exportedAt: t.String(),
});

export const uploadDocumentAssetBody = t.Object({ file: t.File() });

export const documentAssetFromChatBody = t.Object({
  chatAttachmentId: t.String({
    format: 'uuid',
    description: 'Attachment id from the chat file marker.',
  }),
});

export const DocumentAssetResponse = t.Object({
  id: t.String({ format: 'uuid' }),
  filename: t.String(),
  contentType: t.String(),
  sizeBytes: t.Number(),
  uploadedByUserId: t.Nullable(t.String()),
  createdAt: t.String(),
  url: t.String(),
  embedUrl: t.String({ description: 'The address to use in the page text to show this file.' }),
});

export const DocumentAssetListResponse = t.Array(DocumentAssetResponse);

export const ViewDocumentAssetResponse = t.Object({
  images: ViewAttachmentsResponse.properties.images,
  others: t.Array(t.Composite([DocumentAssetResponse, AttachmentContent])),
});

export const deleteDocumentQuery = t.Object({
  version: t.Integer({ minimum: 1 }),
});

export const collaborationQuery = t.Object({
  epoch: t.String({ format: 'uuid' }),
  version: t.Numeric({ minimum: 0 }),
});
export const collaborationSaveBody = t.Object({
  epoch: t.String({ format: 'uuid' }),
  version: t.Integer({ minimum: 0 }),
  clientId: t.String({ minLength: 1, maxLength: 64 }),
  steps: t.Array(t.Record(t.String(), t.Any()), { minItems: 1, maxItems: 1000 }),
  content: t.String({ maxLength: 250_000 }),
});
export const collaborationSessionResponse = t.Object({
  documentId: t.Number(),
  epoch: t.String(),
  version: t.Number(),
  contentJson: t.Record(t.String(), t.Any()),
});
export const collaborationStepsResponse = t.Object({
  epoch: t.String(),
  version: t.Number(),
  documentVersion: t.Number(),
  hasMore: t.Boolean(),
  steps: t.Array(t.Object({ clientId: t.String(), step: t.Record(t.String(), t.Any()) })),
});
// What a save changed on the page. The editor holds the text it sent.
export const collaborationSaveResponse = t.Object({
  version: t.Number(),
  title: t.String(),
  updatedAt: t.String(),
  updatedByUserId: t.Nullable(t.String()),
});
export const documentCommentParams = t.Object({
  documentId: t.Numeric(),
  commentId: t.String({ format: 'uuid' }),
});
export const documentCommentReactionParams = t.Object({
  documentId: t.Numeric(),
  commentId: t.String({ format: 'uuid' }),
  emoji: reactionEmoji,
});
export const documentCommentBody = t.Object({
  body: t.String({
    minLength: 1,
    maxLength: 10_000,
    description: 'Tag someone who reads the document, or an AI agent, with @username.',
  }),
  parentId: t.Optional(
    t.String({
      format: 'uuid',
      description: 'First comment of the thread to reply in. Omit to start a thread.',
    }),
  ),
  quote: t.Optional(t.String({ maxLength: 2000 })),
  from: t.Optional(t.Integer({ minimum: 0 })),
  to: t.Optional(t.Integer({ minimum: 1 })),
  version: t.Optional(
    t.Integer({
      minimum: 1,
      description: 'Document version of the selected text. Required to start a thread.',
    }),
  ),
});
export const documentCommentUpdateBody = t.Object({
  body: t.Optional(t.String({ minLength: 1, maxLength: 10_000 })),
  resolved: t.Optional(t.Boolean()),
});
export const documentCommentResponse = t.Object({
  documentVersion: t.Number(),
  id: t.String(),
  documentId: t.Number(),
  parentId: t.Nullable(t.String()),
  authorId: t.Nullable(t.String()),
  authorName: t.Nullable(t.String()),
  body: t.String(),
  quote: t.String(),
  from: t.Nullable(t.Number()),
  to: t.Nullable(t.Number()),
  orphaned: t.Boolean(),
  resolvedAt: t.Nullable(t.String()),
  resolvedByName: t.Nullable(t.String({ description: 'Who resolved the thread.' })),
  createdAt: t.String(),
  updatedAt: t.String(),
  reactions: t.Array(CommentReactionResponse),
});
export const documentThreadForYouResponse = t.Object({
  threadId: t.String({ description: "The thread's first comment." }),
  ...spaceColumns,
  documentId: t.Number(),
  documentTitle: t.String(),
  documentIcon: t.Nullable(t.String()),
  authorId: t.Nullable(t.String()),
  authorName: t.Nullable(t.String()),
  authorImage: t.Nullable(t.String()),
  body: t.String({ description: 'The last message of the thread.' }),
  kind: t.Union([t.Literal('mention'), t.Literal('reply')], {
    description: '`mention` when the last message mentions you, `reply` otherwise.',
  }),
  createdAt: t.String(),
});

// The caller's access comes with each space's pages: it decides what the pages offer. A project
// space also carries the caller's place in the project and its role matrix.
export const DocumentsHomeResponse = t.Array(
  t.Object({
    ...spaceColumns,
    rights: documentRights,
    manage: t.Boolean(),
    viewer: t.Nullable(ViewerResponse),
    permissions: t.Nullable(PermissionMatrixSchema),
    hasPages: t.Boolean(),
    documents: DocumentSummaryListResponse,
    forYou: t.Array(documentThreadForYouResponse),
  }),
);
