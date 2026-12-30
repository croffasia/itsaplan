import { documentCollaborationRoutes } from './collaboration-routes';
import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import {
  assertFeatureEnabled,
  assertPermission,
  readableProjectIds,
  requireUser,
  teamAccesses,
} from '#shared/access';
import { getLimits } from '#shared/limits';
import { addFavorite, removeFavorite } from '#modules/favorites/service';
import { getInitiativeOwner, seesInitiativeOf } from '#modules/initiatives/access';
import { assertMcpAllowed, guards } from '#shared/guards';
import { getProjectById, getProjectsByIds } from '#modules/projects/service';
import { teamParams } from '#modules/teams/model';
import { workspaceParams } from '#modules/workspaces/model';
import { spaceSharingEnabled } from '#modules/workspaces/service';
import { cancelMovedApprovals } from '#modules/agents/approvals/decide';
import { emitRunsCanceled } from '#modules/agents/core/run-finished';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { isMcpRequest } from '#shared/mcp-request';
import { mcpImageTool, mcpTool } from '#mcp/generate';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import {
  AttachmentUploadUrlResponse,
  createAttachmentUploadBody,
  importAttachmentBody,
  rawAttachmentQuery,
} from '#modules/attachments/model';
import {
  attachmentObjectResponse,
  deleteAttachmentObject,
  readImportedFile,
  safeAttachmentFilename,
  VIEWABLE_IMAGES,
} from '#modules/attachments/storage';
import { inferAttachmentContentType, mintAttachmentUpload } from '#modules/attachments/uploads';
import {
  getChatAttachmentByPublicId,
  readAttachmentBytes,
  viewFile,
} from '#modules/chat-attachments/service';
import {
  DocumentAccessCandidateListResponse,
  createDocumentBody,
  deleteDocumentQuery,
  documentAssetFromChatBody,
  documentAssetParams,
  documentAccessBody,
  documentOwnershipBody,
  documentParams,
  documentPinBody,
  documentRevisionParams,
  documentChangesQuery,
  DocumentChangesResponse,
  DocumentVisitResponse,
  DocumentExportResponse,
  DocumentAssetListResponse,
  DocumentAssetResponse,
  DocumentPinResponse,
  DocumentPreferenceResponse,
  DocumentInitiativeLinkListResponse,
  DocumentIssueLinkListResponse,
  DocumentIssueLinkResponse,
  IssueDocumentLinkListResponse,
  IssueDocumentLinkResponse,
  DocumentResponse,
  DocumentRevisionListResponse,
  DocumentRevisionResponse,
  DocumentSummaryListResponse,
  documentVersionBody,
  documentIssueParams,
  duplicateDocumentBody,
  issueDocumentsParams,
  linkDocumentIssueBody,
  documentInitiativeParams,
  initiativeDocumentsParams,
  initiativeDocumentsAcrossParams,
  InitiativeDocumentLinkListResponse,
  linkDocumentInitiativeBody,
  listDocumentsQuery,
  DocumentsHomeResponse,
  documentsHomeQuery,
  documentsSearchQuery,
  linkableDocumentsQuery,
  updateDocumentBody,
  updateDocumentPreferenceBody,
  DocumentLocationResponse,
  moveDocumentBody,
  uploadDocumentAssetBody,
  ViewDocumentAssetResponse,
  DocumentSpaceSettingsResponse,
  documentSpaceSettingsBody,
} from './model';
import {
  archiveDocument,
  assertDocumentAssetUploadTarget,
  assertDocumentUploadAllowed,
  createDocument,
  deleteDocument,
  deleteDocumentAsset,
  documentLocation,
  duplicateDocument,
  exportDocument,
  getDocument,
  getDocumentAsset,
  getDocumentRevision,
  homeSpaces,
  listDocumentRevisions,
  listDocumentAssets,
  listDocuments,
  listHomeDocuments,
  spacesWithPages,
  moveDocumentToSpace,
  restoreDocument,
  restoreDocumentRevision,
  setDocumentAccess,
  setDocumentLocked,
  setDocumentPinned,
  seesDocument,
  storeDocumentAsset,
  transferDocumentOwnership,
  updateDocument,
  type DocumentAssetRow,
  documentAssetPath,
} from './service';
import {
  addDocumentInitiativeLink,
  addDocumentIssueLink,
  listDocumentInitiativeLinks,
  listDocumentIssueLinks,
  listInitiativeDocumentLinks,
  listInitiativeDocumentLinksAcross,
  listIssueDocumentLinks,
  projectLinkSpaces,
  removeDocumentInitiativeLink,
  removeDocumentIssueLink,
} from './links';
import { listDocumentAccessCandidates, listSpaceEditorCandidates } from './access';
import { listDocumentThreadsForUser } from './comments';
import { documentGuards } from './guards';
import { getDocumentChanges, visitDocument } from './changes';
import {
  documentRightsOf,
  getSpaceEditors,
  moveTargetSpace,
  projectSpace,
  readableSpaces,
  requireSpaceAccess,
  sameSpace,
  spaceOf,
  updateSpaceEditors,
  type DocumentSpace,
  type SpaceAccess,
} from './space';

function documentAssetDto(documentId: number, asset: DocumentAssetRow) {
  const url = documentAssetPath(documentId, asset.publicId);
  return {
    id: asset.publicId,
    filename: asset.filename,
    contentType: asset.contentType,
    sizeBytes: asset.sizeBytes,
    uploadedByUserId: asset.uploadedByUserId,
    createdAt: asset.createdAt,
    url,
    // The web serves a page's files through its own route.
    embedUrl: `/protected-media${url}`,
  };
}

const OWNER_ONLY =
  'Only its owner, or an admin of its Docs (a project owner, the admins of a team or of the ' +
  'workspace) on a public document, can do this.';
const EMBED_HINT =
  'The file shows in the document only after you add `embedUrl` from the result to its ' +
  'text: ![name](embedUrl) for an image, [name](embedUrl) for other files.';
const CREATE_DESCRIPTION =
  'Create a public or private Markdown document, optionally under a parent document. ' +
  'A document created under a private parent is private and shared with the people ' +
  'who see that parent.';

function idList(value: string | undefined): number[] {
  return value ? value.split(',').map(Number) : [];
}

type CreateBody = typeof createDocumentBody.static;

function createIn(space: DocumentSpace, userId: string, body: CreateBody) {
  return createDocument({
    space,
    userId,
    title: body.title,
    content: body.content,
    contentJson: body.contentJson,
    icon: body.icon,
    cover: body.cover,
    coverPosition: body.coverPosition,
    metadata: body.metadata,
    fullWidth: body.fullWidth,
    isPrivate: body.isPrivate,
    parentId: body.parentId,
  });
}

async function spaceSettings(docs: SpaceAccess) {
  const [editors, people, sharingEnabled] = await Promise.all([
    getSpaceEditors(docs.space),
    listSpaceEditorCandidates(docs.space),
    spaceSharingEnabled(docs.space.workspaceId, docs.space.teamId),
  ]);
  return { ...editors, rights: docs.rights, manage: docs.manage, sharingEnabled, people };
}

function chatReaches(
  space: DocumentSpace,
  source: { id: number; teamId: number; workspaceId: number },
): boolean {
  if (space.projectId !== null) return source.id === space.projectId;
  if (space.teamId !== null) return source.teamId === space.teamId;
  return source.workspaceId === space.workspaceId;
}

// A chat attachment comes into a page from a chat the caller reads: of the page's project, or of
// a project of the page's team or workspace that this request reaches, as the run binding and MCP
// allow.
async function assertChatAttachmentReachable(
  docs: SpaceAccess,
  attachmentProjectId: number,
  user: Parameters<typeof assertPermission>[1],
  headers: Headers,
): Promise<void> {
  const source = await getProjectById(attachmentProjectId);
  if (!source || !chatReaches(docs.space, source)) {
    throw new HttpError(404, 'Attachment not found');
  }
  await assertPermission(attachmentProjectId, user, 'ai_agents', 'read');
  await assertMcpAllowed(attachmentProjectId, headers);
}

// The initiatives of a project page follow the project's own section and role.
async function assertProjectInitiatives(
  docs: SpaceAccess,
  user: Parameters<typeof assertPermission>[1],
  action: 'read' | 'edit',
): Promise<void> {
  if (!docs.project) return;
  assertFeatureEnabled(docs.project, 'initiatives');
  await assertPermission(docs.project.id, user, 'initiatives', action);
}

export const documentRoutes = new Elysia({
  name: 'documents',
  detail: { tags: ['Documents'] },
})
  .use(authContext)
  .use(guards)
  .use(documentGuards)
  .use(documentCollaborationRoutes)
  // What the Docs of a workspace's Home show before a tree is opened, read in one query per kind
  // for every space: the caller's access, the threads that wait for them, the pages
  // listHomeDocuments picks, and whether the space holds any page the caller sees. Web-only.
  .get(
    '/workspaces/:workspaceId/documents/home',
    async ({ params, user, query }) => {
      const userId = requireUser(user).id;
      const { accesses, others, projects, spaces } = await homeSpaces(
        params.workspaceId,
        userId,
        idList(query.projects),
      );
      const [documents, threads, teams, filled] = await Promise.all([
        listHomeDocuments(spaces, userId, idList(query.opened)),
        listDocumentThreadsForUser(spaces, userId),
        teamAccesses([...new Set(projects.map((p) => p.teamId))], userId),
        spacesWithPages(spaces, userId),
      ]);
      const contents = (space: DocumentSpace) => ({
        hasPages: filled.some((one) => sameSpace(one, space)),
        documents: documents.filter((document) => sameSpace(spaceOf(document), space)),
        forYou: threads.filter((thread) => sameSpace(spaceOf(thread), space)),
      });
      return [
        ...others.map(({ space, rights, manage }) => ({
          ...space,
          rights,
          manage,
          viewer: null,
          permissions: null,
          ...contents(space),
        })),
        ...projects.map((project) => {
          const access = accesses.get(project.id)!;
          const space = projectSpace(project);
          return {
            ...space,
            rights: documentRightsOf(access.permissions),
            manage: access.role === 'owner',
            viewer: {
              role: access.role,
              teamRole: teams.get(project.teamId)?.role ?? null,
              via: access.via,
            },
            permissions: access.permissions,
            ...contents(space),
          };
        }),
      ];
    },
    {
      params: workspaceParams,
      query: documentsHomeQuery,
      response: { 200: DocumentsHomeResponse, ...errors(400, 401) },
      detail: { summary: 'List the pages of the Docs a workspace Home shows' },
    },
  )
  // The live pages in the Docs a workspace Home shows, those whose title or text matches q when it
  // is given. Web-only.
  .get(
    '/workspaces/:workspaceId/documents/search',
    async ({ params, user, query }) => {
      const userId = requireUser(user).id;
      const { spaces } = await homeSpaces(params.workspaceId, userId, idList(query.projects));
      return listDocuments(spaces, userId, { q: query.q });
    },
    {
      params: workspaceParams,
      query: documentsSearchQuery,
      response: { 200: DocumentSummaryListResponse, ...errors(400, 401) },
      detail: { summary: 'List or search the pages of the Docs a workspace Home shows' },
    },
  )
  .get(
    '/projects/:projectKey/documents',
    async ({ project, query, user }) =>
      listDocuments([projectSpace(project)], requireUser(user).id, {
        q: query.q,
        archived: query.archived === 'true',
      }),
    {
      permission: ['documents', 'read'],
      feature: 'documents',
      query: listDocumentsQuery,
      response: { 200: DocumentSummaryListResponse, ...commonErrors },
      detail: {
        summary: "List a project's documents",
        description:
          'List the document tree you can see, without content. q searches the title and the Markdown.',
        ...mcpTool('list_documents'),
      },
    },
  )
  .post(
    '/projects/:projectKey/documents',
    async ({ project, user, body, set }) => {
      set.status = 201;
      return createIn(projectSpace(project), requireUser(user).id, body);
    },
    {
      permission: ['documents', 'create'],
      feature: 'documents',
      body: createDocumentBody,
      response: { 201: DocumentResponse, ...commonErrors },
      detail: {
        summary: 'Create a document',
        description: CREATE_DESCRIPTION,
        ...mcpTool('create_document'),
      },
    },
  )
  .get(
    '/teams/:teamId/documents',
    async ({ docs, query, user }) =>
      listDocuments([docs.space], requireUser(user).id, {
        q: query.q,
        archived: query.archived === 'true',
      }),
    {
      teamDocuments: 'read',
      params: teamParams,
      query: listDocumentsQuery,
      response: { 200: DocumentSummaryListResponse, ...commonErrors },
      detail: {
        summary: "List a team's own documents",
        description:
          "List the document tree of a team's own Docs, outside its projects, without content. " +
          'q searches the title and the Markdown.',
        ...mcpTool('list_team_documents'),
      },
    },
  )
  .post(
    '/teams/:teamId/documents',
    async ({ docs, user, body, set }) => {
      set.status = 201;
      return createIn(docs.space, requireUser(user).id, body);
    },
    {
      teamDocuments: 'create',
      params: teamParams,
      body: createDocumentBody,
      response: { 201: DocumentResponse, ...commonErrors },
      detail: {
        summary: "Create a document in a team's own Docs",
        description: `${CREATE_DESCRIPTION} Its team's members read it.`,
        ...mcpTool('create_team_document'),
      },
    },
  )
  .get('/teams/:teamId/documents/settings', ({ docs }) => spaceSettings(docs), {
    teamDocuments: 'read',
    params: teamParams,
    response: { 200: DocumentSpaceSettingsResponse, ...accessErrors },
    detail: { summary: "Read who edits a team's own Docs" },
  })
  .patch(
    '/teams/:teamId/documents/settings',
    async ({ docs, body }) => {
      await updateSpaceEditors(docs, body);
      return spaceSettings(docs);
    },
    {
      teamDocuments: 'read',
      params: teamParams,
      body: documentSpaceSettingsBody,
      response: { 200: DocumentSpaceSettingsResponse, ...commonErrors },
      detail: { summary: "Change who edits a team's own Docs" },
    },
  )
  .get(
    '/workspaces/:workspaceId/documents',
    async ({ docs, query, user }) =>
      listDocuments([docs.space], requireUser(user).id, {
        q: query.q,
        archived: query.archived === 'true',
      }),
    {
      workspaceDocuments: 'read',
      params: workspaceParams,
      query: listDocumentsQuery,
      response: { 200: DocumentSummaryListResponse, ...commonErrors },
      detail: {
        summary: "List a workspace's own documents",
        description:
          "List the document tree of a workspace's own Docs, outside its teams and projects, " +
          'without content. q searches the title and the Markdown.',
        ...mcpTool('list_workspace_documents'),
      },
    },
  )
  .post(
    '/workspaces/:workspaceId/documents',
    async ({ docs, user, body, set }) => {
      set.status = 201;
      return createIn(docs.space, requireUser(user).id, body);
    },
    {
      workspaceDocuments: 'create',
      params: workspaceParams,
      body: createDocumentBody,
      response: { 201: DocumentResponse, ...commonErrors },
      detail: {
        summary: "Create a document in a workspace's own Docs",
        description: `${CREATE_DESCRIPTION} Everyone in the workspace reads it.`,
        ...mcpTool('create_workspace_document'),
      },
    },
  )
  .get('/workspaces/:workspaceId/documents/settings', ({ docs }) => spaceSettings(docs), {
    workspaceDocuments: 'read',
    params: workspaceParams,
    response: { 200: DocumentSpaceSettingsResponse, ...accessErrors },
    detail: { summary: "Read who edits a workspace's own Docs" },
  })
  .patch(
    '/workspaces/:workspaceId/documents/settings',
    async ({ docs, body }) => {
      await updateSpaceEditors(docs, body);
      return spaceSettings(docs);
    },
    {
      workspaceDocuments: 'read',
      params: workspaceParams,
      body: documentSpaceSettingsBody,
      response: { 200: DocumentSpaceSettingsResponse, ...commonErrors },
      detail: { summary: "Change who edits a workspace's own Docs" },
    },
  )
  .get(
    '/projects/:projectKey/documents/for-issue/:issueId',
    async ({ project, params, user }) => {
      const current = requireUser(user);
      await assertPermission(project.id, current, 'documents', 'read');
      const links = await listIssueDocumentLinks(project.id, params.issueId, current.id);
      if (!links) throw new HttpError(404, 'Issue not found');
      return links;
    },
    {
      permission: ['work_items', 'read'],
      feature: 'documents',
      params: issueDocumentsParams,
      response: { 200: IssueDocumentLinkListResponse, ...commonErrors },
      detail: {
        summary: 'List Docs linked to a work item',
        description:
          'List the documents linked to an issue that you can see: of its project, of its ' +
          "team's own Docs and of its workspace's.",
        ...mcpTool('list_issue_documents'),
      },
    },
  )
  // The live pages a work item or an initiative of the project can link, those whose title or
  // text matches q when it is given. Web-only.
  .get(
    '/projects/:projectKey/documents/linkable',
    async ({ project, query, user }) => {
      const userId = requireUser(user).id;
      const spaces = await projectLinkSpaces(project.id, userId);
      return listDocuments(spaces ?? [], userId, { q: query.q });
    },
    {
      permission: ['documents', 'read'],
      feature: 'documents',
      query: linkableDocumentsQuery,
      response: { 200: DocumentSummaryListResponse, ...commonErrors },
      detail: {
        summary: 'List the pages a work item or an initiative of a project can link',
        description:
          "The live pages of the project, of its team's own Docs and of its workspace's that " +
          'you read.',
      },
    },
  )
  .get(
    '/projects/:projectKey/documents/for-initiative/:initiativeId',
    async ({ project, params, user, request }) => {
      const current = requireUser(user);
      await assertPermission(project.id, current, 'documents', 'read');
      const links = await listInitiativeDocumentLinks(
        project.id,
        params.initiativeId,
        current.id,
        request.headers,
      );
      if (!links) throw new HttpError(404, 'Initiative not found');
      return links;
    },
    {
      permission: ['initiatives', 'read'],
      feature: ['initiatives', 'documents'],
      params: initiativeDocumentsParams,
      response: { 200: IssueDocumentLinkListResponse, ...commonErrors },
      detail: {
        summary: 'List Docs linked to an initiative',
        description:
          'List the documents linked to an initiative that you can see: of the project, of its ' +
          "team's own Docs and of its workspace's.",
        ...mcpTool('list_initiative_documents'),
      },
    },
  )
  .get(
    '/documents/for-initiative/:initiativeId',
    async ({ params, user, request }) => {
      const current = requireUser(user);
      const owner = await getInitiativeOwner(params.initiativeId);
      if (!owner || !(await seesInitiativeOf(owner, current.id, request.headers))) {
        throw new HttpError(404, 'Initiative not found');
      }
      if ((await getLimits(owner.workspaceId)).blockedFeatures.includes('documents')) return [];
      const [projectIds, others] = await Promise.all([
        readableProjectIds(current.id, [
          ['documents', 'read'],
          ['initiatives', 'read'],
        ]),
        readableSpaces(owner.workspaceId, current.id),
      ]);
      const projects = (await getProjectsByIds(projectIds)).filter(
        (project) => project.workspaceId === owner.workspaceId,
      );
      return listInitiativeDocumentLinksAcross(
        owner.id,
        [...projects.map(projectSpace), ...others.map((access) => access.space)],
        current.id,
      );
    },
    {
      params: initiativeDocumentsAcrossParams,
      response: { 200: InitiativeDocumentLinkListResponse, ...accessErrors },
      detail: {
        summary: 'List Docs linked to an initiative everywhere',
        description:
          'List the documents linked to an initiative in the Docs you read: of projects, each ' +
          'with its project, of teams and of the workspace.',
      },
    },
  )
  .get(
    '/documents/:documentId',
    async ({ docs, params, user }) => {
      const document = await getDocument(docs.space, params.documentId, requireUser(user).id);
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentResponse, ...commonErrors },
      detail: {
        summary: 'Get a document',
        description: 'Get a document you can see, with its Markdown content.',
        ...mcpTool('get_document'),
      },
    },
  )
  .get(
    '/documents/:documentId/location',
    async ({ docs }) => {
      const located = await documentLocation(docs.space);
      if (!located) throw new HttpError(404, 'Document not found');
      return located;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentLocationResponse, ...accessErrors },
      detail: {
        summary: 'Find where a document is',
        description: 'The project, team or workspace that holds a document now.',
      },
    },
  )
  .get(
    '/documents/:documentId/access-candidates',
    ({ docs }) => listDocumentAccessCandidates(docs.space),
    {
      document: 'edit',
      params: documentParams,
      response: { 200: DocumentAccessCandidateListResponse, ...accessErrors },
      detail: {
        summary: 'List who a document can be shared with',
        description:
          'The people a private document can be shared with: who reads its Docs. `canAccess` ' +
          'false means their role cannot read Docs at all, so sharing with them is rejected.',
      },
    },
  )
  .get(
    '/documents/:documentId/issues',
    async ({ docs, params, user, request }) => {
      const current = requireUser(user);
      if (docs.project) await assertPermission(docs.project.id, current, 'work_items', 'read');
      const links = await listDocumentIssueLinks(
        docs.space,
        params.documentId,
        current.id,
        request.headers,
      );
      if (!links) throw new HttpError(404, 'Document not found');
      return links;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentIssueLinkListResponse, ...commonErrors },
      detail: {
        summary: 'List work items linked to a document',
        description: 'List the issues linked to a document that you can see.',
        ...mcpTool('list_document_issues'),
      },
    },
  )
  .post(
    '/documents/:documentId/issues',
    async ({ docs, params, body, user, set, request }) => {
      const link = await addDocumentIssueLink({
        space: docs.space,
        documentId: params.documentId,
        issueId: body.issueId,
        userId: requireUser(user).id,
        headers: request.headers,
      });
      set.status = 201;
      return link;
    },
    {
      document: 'edit',
      params: documentParams,
      body: linkDocumentIssueBody,
      response: { 201: DocumentIssueLinkResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Link a document to a work item',
        description:
          'Link an active document to an issue: of its project, of a project of its team, or ' +
          'of a project of its workspace, by where the document is. You need edit access to ' +
          'both.',
        ...mcpTool('link_document_issue'),
      },
    },
  )
  .delete(
    '/documents/:documentId/issues/:issueId',
    async ({ docs, params, user, request }) => {
      const removed = await removeDocumentIssueLink({
        space: docs.space,
        documentId: params.documentId,
        issueId: params.issueId,
        userId: requireUser(user).id,
        headers: request.headers,
      });
      if (!removed) throw new HttpError(404, 'Document link not found');
      return noContent();
    },
    {
      document: 'edit',
      params: documentIssueParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Unlink a document from a work item',
        description: 'Remove a link between a document and an issue.',
        ...mcpTool('unlink_document_issue'),
      },
    },
  )
  .get(
    '/documents/:documentId/initiatives',
    async ({ docs, params, user, request }) => {
      const current = requireUser(user);
      await assertProjectInitiatives(docs, current, 'read');
      const links = await listDocumentInitiativeLinks(
        docs.space,
        params.documentId,
        current.id,
        request.headers,
      );
      if (!links) throw new HttpError(404, 'Document not found');
      return links;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentInitiativeLinkListResponse, ...commonErrors },
      detail: {
        summary: 'List initiatives linked to a document',
        description: 'List the initiatives linked to a document.',
        ...mcpTool('list_document_initiatives'),
      },
    },
  )
  .post(
    '/documents/:documentId/initiatives',
    async ({ docs, params, body, user, set, request }) => {
      const current = requireUser(user);
      await assertProjectInitiatives(docs, current, 'edit');
      const link = await addDocumentInitiativeLink({
        space: docs.space,
        documentId: params.documentId,
        initiativeId: body.initiativeId,
        userId: current.id,
        headers: request.headers,
      });
      set.status = 201;
      return link;
    },
    {
      document: 'edit',
      params: documentParams,
      body: linkDocumentInitiativeBody,
      response: { 201: IssueDocumentLinkResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Link a document to an initiative',
        description:
          'Link an active document to an initiative of its workspace: one its team leads, one ' +
          'holding issues of its project, or another one you see. On a project document you ' +
          "need edit access to initiatives in the document's project.",
        ...mcpTool('link_document_initiative'),
      },
    },
  )
  .delete(
    '/documents/:documentId/initiatives/:initiativeId',
    async ({ docs, params, user }) => {
      const current = requireUser(user);
      await assertProjectInitiatives(docs, current, 'edit');
      const removed = await removeDocumentInitiativeLink({
        space: docs.space,
        documentId: params.documentId,
        initiativeId: params.initiativeId,
        userId: current.id,
      });
      if (!removed) throw new HttpError(404, 'Document link not found');
      return noContent();
    },
    {
      document: 'edit',
      params: documentInitiativeParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Unlink a document from an initiative',
        description: 'Remove a link between a document and an initiative.',
        ...mcpTool('unlink_document_initiative'),
      },
    },
  )
  .get(
    '/documents/:documentId/assets',
    async ({ docs, params, user }) => {
      const assets = await listDocumentAssets(docs.space, params.documentId, requireUser(user).id);
      if (!assets) throw new HttpError(404, 'Document not found');
      return assets.map((asset) => documentAssetDto(params.documentId, asset));
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentAssetListResponse, ...commonErrors },
      detail: {
        summary: 'List document assets',
        description:
          "List a document's files. Open a file with " +
          'view_document_asset, because `url` needs a browser session.',
        ...mcpTool('list_document_assets'),
      },
    },
  )
  .post(
    '/documents/:documentId/assets',
    async ({ docs, params, user, body, set }) => {
      const userId = requireUser(user).id;
      if (!(await assertDocumentAssetUploadTarget(docs.space, params.documentId, userId))) {
        throw new HttpError(404, 'Document not found');
      }
      const file = body.file;
      if (!(file instanceof File) || file.size === 0) throw new HttpError(400, 'File is empty');
      const asset = await storeDocumentAsset({
        space: docs.space,
        documentId: params.documentId,
        userId,
        filename: safeAttachmentFilename(file.name),
        contentType: file.type || 'application/octet-stream',
        bytes: Buffer.from(await file.arrayBuffer()),
      });
      set.status = 201;
      return documentAssetDto(params.documentId, asset);
    },
    {
      document: 'edit',
      params: documentParams,
      body: uploadDocumentAssetBody,
      response: { 201: DocumentAssetResponse, ...commonErrors, ...errors(409, 413, 502) },
      detail: {
        summary: 'Upload a document asset',
        description:
          'Store a file for an active, unlocked Docs page. Instance MIME, file-size and Docs quota limits apply.',
      },
    },
  )
  .post(
    '/documents/:documentId/assets/import',
    async ({ docs, params, user, body, set }) => {
      const userId = requireUser(user).id;
      if (!(await assertDocumentAssetUploadTarget(docs.space, params.documentId, userId))) {
        throw new HttpError(404, 'Document not found');
      }
      const { bytes, contentType } = await readImportedFile(body);
      const asset = await storeDocumentAsset({
        space: docs.space,
        documentId: params.documentId,
        userId,
        filename: safeAttachmentFilename(body.filename),
        contentType,
        bytes,
      });
      set.status = 201;
      return documentAssetDto(params.documentId, asset);
    },
    {
      document: 'edit',
      params: documentParams,
      body: importAttachmentBody,
      response: { 201: DocumentAssetResponse, ...commonErrors, ...errors(409, 413, 502) },
      detail: {
        summary: 'Add a document asset from a URL or base64',
        description: `Store a file for an active, unlocked document, from \`url\` or \`contentBase64\`. Over MCP, upload a local file with \`create_document_asset_upload\`. ${EMBED_HINT}`,
        ...mcpTool('add_document_asset'),
      },
    },
  )
  .post(
    '/documents/:documentId/assets/upload-url',
    async ({ docs, params, user, body, set, request }) => {
      const userId = requireUser(user).id;
      if (!(await assertDocumentAssetUploadTarget(docs.space, params.documentId, userId))) {
        throw new HttpError(404, 'Document not found');
      }
      const filename = safeAttachmentFilename(body.filename);
      const contentType = inferAttachmentContentType(filename, body.contentType);
      await assertDocumentUploadAllowed(docs.space, body.sizeBytes ?? 1, contentType);
      const upload = await mintAttachmentUpload({
        target: { kind: 'document', space: docs.space, documentId: params.documentId },
        userId,
        filename,
        contentType,
        sha256: body.sha256,
        sizeBytes: body.sizeBytes,
        viaMcp: isMcpRequest(request.headers),
      });
      set.status = 201;
      return upload;
    },
    {
      document: 'edit',
      params: documentParams,
      body: createAttachmentUploadBody,
      response: { 201: AttachmentUploadUrlResponse, ...commonErrors, ...errors(409, 413) },
      detail: {
        summary: 'Create a signed upload URL for a document asset',
        description:
          'Create a short-lived, single-use upload URL bound to the file `sha256` to attach a ' +
          'local file to an active, unlocked Docs page without base64. Upload raw file bytes ' +
          'directly with `curl -fsS -T /path/to/file "<uploadUrl>"` (or ' +
          '`curl -fsS --data-binary @/path/to/file "<uploadUrl>"`). ' +
          EMBED_HINT,
        ...mcpTool('create_document_asset_upload'),
      },
    },
  )
  .post(
    '/documents/:documentId/assets/from-chat',
    async ({ docs, params, user, body, set, request }) => {
      const current = requireUser(user);
      if (!(await assertDocumentAssetUploadTarget(docs.space, params.documentId, current.id))) {
        throw new HttpError(404, 'Document not found');
      }
      const source = await getChatAttachmentByPublicId(body.chatAttachmentId);
      if (!source) throw new HttpError(404, 'Attachment not found');
      await assertChatAttachmentReachable(docs, source.projectId, current, request.headers);
      const asset = await storeDocumentAsset({
        space: docs.space,
        documentId: params.documentId,
        userId: current.id,
        filename: source.filename,
        contentType: source.contentType,
        bytes: await readAttachmentBytes(source.s3Key),
      });
      set.status = 201;
      return documentAssetDto(params.documentId, asset);
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentAssetFromChatBody,
      response: { 201: DocumentAssetResponse, ...commonErrors, ...errors(409, 413, 502) },
      detail: {
        summary: 'Copy a chat attachment into a document',
        description: `Copy a file attached in a chat into an active, unlocked document: a chat of the document's project, or of a project of its team or workspace. Get the id from the [file: "name" (attachment id: …)] marker. The chat keeps its copy. ${EMBED_HINT}`,
        ...mcpTool('add_document_asset_from_chat'),
      },
    },
  )
  .get(
    '/documents/:documentId/assets/:publicId/view',
    async ({ docs, params, user }) => {
      const asset = await getDocumentAsset(
        docs.space,
        params.documentId,
        params.publicId,
        requireUser(user).id,
      );
      if (!asset) throw new HttpError(404, 'Asset not found');
      return viewFile(asset, documentAssetDto(params.documentId, asset));
    },
    {
      document: 'read',
      params: documentAssetParams,
      response: { 200: ViewDocumentAssetResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'View a document asset',
        description:
          `Open one file of a document. An image comes back as the image (${VIEWABLE_IMAGES}). ` +
          'Other files come back in `others`, plus the full text of a PDF or text file, or the ' +
          'column headers and first rows of a .xlsx, .csv or .docx file.',
        ...mcpImageTool('view_document_asset'),
      },
    },
  )
  .get(
    '/documents/:documentId/assets/:publicId/raw',
    async ({ docs, params, query, request, user }) => {
      const asset = await getDocumentAsset(
        docs.space,
        params.documentId,
        params.publicId,
        requireUser(user).id,
      );
      if (!asset) throw new HttpError(404, 'Asset not found');
      return attachmentObjectResponse({
        s3Key: asset.s3Key,
        contentType: asset.contentType,
        filename: asset.filename,
        request,
        download: query.download != null,
      });
    },
    {
      document: 'read',
      params: documentAssetParams,
      query: rawAttachmentQuery,
      response: { ...commonErrors },
      detail: {
        summary: 'Download a document asset',
        description: "Download an asset after re-checking the caller's access to its page.",
      },
    },
  )
  .delete(
    '/documents/:documentId/assets/:publicId',
    async ({ docs, params, user }) => {
      const asset = await deleteDocumentAsset(
        docs.space,
        params.documentId,
        params.publicId,
        requireUser(user).id,
        docs.manage,
      );
      if (!asset) throw new HttpError(404, 'Asset not found');
      await deleteAttachmentObject(asset.s3Key);
      return noContent();
    },
    {
      document: 'delete',
      params: documentAssetParams,
      response: { 204: t.Void(), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Delete a document asset',
        description: `Permanently delete a file from an active, unlocked document. The document text keeps its reference: remove it with update_document. ${OWNER_ONLY}`,
        ...mcpTool('delete_document_asset'),
      },
    },
  )
  .get(
    '/documents/:documentId/export',
    async ({ docs, params, user }) => {
      const exported = await exportDocument(docs.space, params.documentId, requireUser(user).id);
      if (!exported) throw new HttpError(404, 'Document not found');
      return exported;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentExportResponse, ...commonErrors },
      detail: {
        summary: 'Export a document',
        description:
          'Export a document: a stable filename, the Markdown body and version metadata.',
        ...mcpTool('export_document'),
      },
    },
  )
  .get(
    '/documents/:documentId/revisions',
    async ({ docs, params, user }) => {
      const revisions = await listDocumentRevisions(
        docs.space,
        params.documentId,
        requireUser(user).id,
      );
      if (!revisions) throw new HttpError(404, 'Document not found');
      return revisions;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentRevisionListResponse, ...commonErrors },
      detail: {
        summary: 'List document revisions',
        description: "List a document's past versions, newest first.",
        ...mcpTool('list_document_revisions'),
      },
    },
  )
  .get(
    '/documents/:documentId/changes',
    async ({ docs, params, query, user }) => {
      const changes = await getDocumentChanges(
        docs.space,
        params.documentId,
        requireUser(user).id,
        query.from,
        query.to ?? null,
      );
      if (!changes) throw new HttpError(404, 'Document not found');
      return changes;
    },
    {
      document: 'read',
      params: documentParams,
      query: documentChangesQuery,
      response: { 200: DocumentChangesResponse, ...commonErrors },
      detail: {
        summary: 'Compare two document versions',
        description:
          'The editor JSON of a document at two versions, the current one when `to` is left ' +
          'out, and the people who saved the versions between them.',
      },
    },
  )
  .post(
    '/documents/:documentId/visit',
    async ({ docs, params, user }) => {
      const visit = await visitDocument(docs.space, params.documentId, requireUser(user).id);
      if (!visit) throw new HttpError(404, 'Document not found');
      return visit;
    },
    {
      document: 'read',
      params: documentParams,
      response: { 200: DocumentVisitResponse, ...accessErrors },
      detail: {
        summary: 'Record a document visit',
        description:
          'Records that you have the document open at its current version, and answers what ' +
          'others saved since your last visit.',
      },
    },
  )
  .get(
    '/documents/:documentId/revisions/:revisionId',
    async ({ docs, params, user }) => {
      const revision = await getDocumentRevision(
        docs.space,
        params.documentId,
        params.revisionId,
        requireUser(user).id,
      );
      if (!revision) throw new HttpError(404, 'Document revision not found');
      return revision;
    },
    {
      document: 'read',
      params: documentRevisionParams,
      response: { 200: DocumentRevisionResponse, ...commonErrors },
      detail: {
        summary: 'Get a document revision',
        description: 'Get the Markdown of one past version of a document.',
        ...mcpTool('get_document_revision'),
      },
    },
  )
  .patch(
    '/documents/:documentId',
    async ({ docs, user, params, body }) => {
      const document = await updateDocument(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'edit',
      params: documentParams,
      body: updateDocumentBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update a document',
        description:
          "Update a document's Markdown, appearance, parent or position. Send the last version " +
          'you read. A stale version or a locked document returns 409. A document moved under a ' +
          'private document takes its access; a private one that would open to other people ' +
          'this way moves only by its owner (403).',
        ...mcpTool('update_document'),
      },
    },
  )
  .post(
    '/documents/:documentId/access',
    async ({ docs, user, params, body }) => {
      if (!body.isPrivate && body.memberIds !== undefined) {
        throw new HttpError(400, 'Only a private document can be shared with chosen members');
      }
      const document = await setDocumentAccess(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.version,
        body.isPrivate,
        body.memberIds,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentAccessBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Change document access',
        description:
          'Make a document public to everyone who reads its Docs, or private to you. A private ' +
          'document can be shared with chosen people: send their user ids in memberIds. Only ' +
          'its owner can do this. An admin of its Docs can first take a public document with ' +
          'transfer_document_ownership. Subpages of a private document take its ' +
          'access and follow its changes; their own access cannot be changed (409).',
        ...mcpTool('set_document_access', { additive: false }),
      },
    },
  )
  .post(
    '/documents/:documentId/ownership',
    async ({ docs, user, params, body }) => {
      const document = await transferDocumentOwnership(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.version,
        body.ownerUserId,
        docs.manage,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentOwnershipBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Transfer document ownership',
        description:
          'Give a document to another person who reads its Docs. Its owner can do this, and an ' +
          'admin of its Docs can take or give away any public document.',
        ...mcpTool('transfer_document_ownership', { additive: false }),
      },
    },
  )
  .post(
    '/documents/:documentId/lock',
    async ({ docs, user, params, body }) => {
      const document = await setDocumentLocked(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.version,
        true,
        docs.manage,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentVersionBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Lock a document',
        description: `Lock a document against changes. ${OWNER_ONLY}`,
        ...mcpTool('lock_document', { additive: false }),
      },
    },
  )
  .post(
    '/documents/:documentId/unlock',
    async ({ docs, user, params, body }) => {
      const document = await setDocumentLocked(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.version,
        false,
        docs.manage,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentVersionBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Unlock a document',
        description: `Unlock a document so it can be changed. ${OWNER_ONLY}`,
        ...mcpTool('unlock_document', { additive: false }),
      },
    },
  )
  .post(
    '/documents/:documentId/archive',
    async ({ docs, user, params, body }) => {
      const document = await archiveDocument(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.version,
        docs.manage,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'delete',
      params: documentParams,
      body: documentVersionBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Archive a document tree',
        description: `Archive a document and its subpages, except a private subpage another person owns under a public page. Content and history are kept. ${OWNER_ONLY}`,
        ...mcpTool('archive_document', { additive: false }),
      },
    },
  )
  .post(
    '/documents/:documentId/move',
    async ({ docs, user, params, body, request }) => {
      const target = await moveTargetSpace(docs.space.workspaceId, body);
      if (!target)
        throw new HttpError(404, body.projectId ? 'Project not found' : 'Team not found');
      await requireSpaceAccess(target, user, 'create', request);
      const userId = requireUser(user).id;
      const moved = await moveDocumentToSpace({
        space: docs.space,
        target,
        documentId: params.documentId,
        userId,
        manage: docs.manage,
        parentId: body.parentId,
        previousSiblingId: body.previousSiblingId ?? null,
        nextSiblingId: body.nextSiblingId ?? null,
        version: body.version,
      });
      if (!moved) throw new HttpError(404, 'Document not found');
      await emitRunsCanceled(moved.canceledRunIds, userId);
      await cancelMovedApprovals({ documentIds: moved.movedIds }, userId);
      return moved.document;
    },
    {
      document: 'delete',
      params: documentParams,
      body: moveDocumentBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Move a document to other Docs',
        description:
          "Move a document and its subpages to another project, to a team's own Docs or to the " +
          "workspace's own Docs, in the same workspace, where you may create documents. Send " +
          'the last version you read. Links to work items the new place does not reach, the pin ' +
          'and the public link are removed; links to initiatives stay. A private document stays ' +
          'shared only with the people who read the new Docs. A subpage you may not move by ' +
          `itself stays where it was, at the top level. ${OWNER_ONLY}`,
      },
    },
  )
  .post(
    '/documents/:documentId/restore',
    async ({ docs, user, params, body }) => {
      const document = await restoreDocument(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.version,
        docs.manage,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'delete',
      params: documentParams,
      body: documentVersionBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Restore a document tree',
        description: `Restore an archived document and the subpages archived with it, except a private subpage another person owns under a public page. If its parent is still archived, it moves to the root. ${OWNER_ONLY}`,
        ...mcpTool('restore_document', { additive: false }),
      },
    },
  )
  .post(
    '/documents/:documentId/duplicate',
    async ({ docs, user, params, body, set }) => {
      const document = await duplicateDocument({
        space: docs.space,
        documentId: params.documentId,
        userId: requireUser(user).id,
        version: body.version,
        title: body.title,
        parentId: body.parentId,
      });
      if (!document) throw new HttpError(404, 'Document not found');
      set.status = 201;
      return document;
    },
    {
      document: 'create',
      params: documentParams,
      body: duplicateDocumentBody,
      response: { 201: DocumentResponse, ...commonErrors, ...errors(409, 413, 502) },
      detail: {
        summary: 'Duplicate a document',
        description: 'Copy a document and its appearance into a new document that you own.',
        ...mcpTool('duplicate_document'),
      },
    },
  )
  .patch(
    '/documents/:documentId/preferences',
    async ({ docs, user, params, body }) => {
      const userId = requireUser(user).id;
      if (!(await seesDocument(docs.space, params.documentId, userId))) {
        throw new HttpError(404, 'Document not found');
      }
      if (body.isFavorite) await addFavorite(userId, 'document', params.documentId);
      else await removeFavorite(userId, 'document', params.documentId);
      return { isFavorite: body.isFavorite };
    },
    {
      document: 'read',
      params: documentParams,
      body: updateDocumentPreferenceBody,
      response: { 200: DocumentPreferenceResponse, ...commonErrors },
      detail: {
        summary: 'Update document preferences',
        description: 'Add a document to your favorites or remove it.',
        ...mcpTool('set_document_preference'),
      },
    },
  )
  .patch(
    '/documents/:documentId/pin',
    async ({ docs, user, params, body }) => {
      const pin = await setDocumentPinned(
        docs.space,
        params.documentId,
        requireUser(user).id,
        body.isPinned,
        { afterId: body.afterId, beforeId: body.beforeId },
      );
      if (!pin) throw new HttpError(404, 'Document not found');
      return pin;
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentPinBody,
      response: { 200: DocumentPinResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Pin, unpin or move a pinned document',
        description:
          'Pin a public document to the home of its Docs for everyone who reads them, or unpin ' +
          'it. A new pin goes last. To put a pinned page in another place, send isPinned true ' +
          'with afterId, beforeId or both: pinned pages from list_documents, ordered by ' +
          'pinPosition. A stale order, or a page that is no longer pinned, returns 409.',
        ...mcpTool('set_document_pin'),
      },
    },
  )
  .post(
    '/documents/:documentId/revisions/:revisionId/restore',
    async ({ docs, user, params, body }) => {
      const document = await restoreDocumentRevision(
        docs.space,
        params.documentId,
        params.revisionId,
        requireUser(user).id,
        body.version,
      );
      if (!document) throw new HttpError(404, 'Document not found');
      return document;
    },
    {
      document: 'edit',
      params: documentRevisionParams,
      body: documentVersionBody,
      response: { 200: DocumentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Restore a document revision',
        description: 'Restore a past version as a new current version. History does not change.',
        ...mcpTool('restore_document_revision', { additive: false }),
      },
    },
  )
  .delete(
    '/documents/:documentId',
    async ({ docs, params, query, user }) => {
      const assetKeys = await deleteDocument(
        docs.space,
        params.documentId,
        requireUser(user).id,
        query.version,
        docs.manage,
      );
      if (!assetKeys) throw new HttpError(404, 'Document not found');
      await Promise.all(assetKeys.map(deleteAttachmentObject));
      return noContent();
    },
    {
      document: 'delete',
      params: documentParams,
      query: deleteDocumentQuery,
      response: { 204: t.Void(), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Delete a document',
        description: `Permanently delete an archived document and its history. Its child documents move to the top level of its Docs. ${OWNER_ONLY}`,
        ...mcpTool('delete_document'),
      },
    },
  );
