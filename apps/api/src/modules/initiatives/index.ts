import { Elysia, t } from 'elysia';
import { mcpImageTool, mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { guards, entityGuard, requiresPermission } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { assertPermission, readableProjectIds, requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { inLockedWorkspace } from '#shared/workspace-locks';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { paginate } from '#shared/pagination';
import { deleteObjects } from '@repo/storage';
import {
  AttachmentResponse,
  AttachmentListResponse,
  publicIdParams,
  rawAttachmentQuery,
  uploadAttachmentBody,
  ViewAttachmentsResponse,
} from '#modules/attachments/model';
import {
  assertAttachmentUploadAllowed,
  attachmentObjectKey,
  attachmentObjectResponse,
  deleteAttachmentObject,
  safeAttachmentFilename,
  storeAttachmentObject,
  viewAttachments,
  VIEWABLE_IMAGES,
} from '#modules/attachments/storage';
import {
  FeedPageResponse,
  InitiativeCountsResponse,
  InitiativeOptionListResponse,
  InitiativePageResponse,
  InitiativeReportResponse,
  InitiativeResponse,
  InitiativeSearchHitListResponse,
  createInitiativeBody,
  initiativeFeedQuery,
  initiativeOptionsQuery,
  initiativeParams,
  listInitiativesQuery,
  searchInitiativesQuery,
  updateInitiativeBody,
} from './model';
import {
  listInitiatives,
  listFavoriteInitiatives,
  listInitiativeOptions,
  searchInitiativesInProjects,
  initiativeStatusCounts,
  getInitiative,
  getInitiativeProjectId,
  createInitiative,
  updateInitiative,
  deleteInitiative,
  addFavoriteInitiative,
  removeFavoriteInitiative,
} from './service';
import {
  createInitiativeAttachment,
  deleteInitiativeAttachment,
  getInitiativeAttachment,
  getInitiativeAttachmentProjectId,
  initiativeAttachmentKeys,
  listInitiativeAttachments,
  removeInitiativeAttachmentEmbeds,
  type InitiativeAttachmentRow,
} from './attachments';
import { listFeed } from './activity';
import { getInitiativeReport } from './report';

// Public shape returned to the UI, identical to an issue attachment's: never the
// object key. `url` is the public, no-auth download route, so it can be embedded
// in the initiative description.
function attachmentDto(a: InitiativeAttachmentRow) {
  return {
    id: a.publicId,
    filename: a.filename,
    contentType: a.contentType,
    sizeBytes: a.sizeBytes,
    createdAt: a.createdAt,
    url: `/initiative-attachments/${a.publicId}/raw`,
  };
}

export const initiativeRoutes = new Elysia({
  name: 'initiatives',
  detail: { tags: ['Initiatives'] },
})
  .use(authContext)
  .use(guards)
  // Guard for routes that address an initiative by its own id (no :projectKey in
  // the path). Set `initiative: "<action>"` in the route options.
  .macro({
    initiative: entityGuard(
      'initiatives',
      'Initiative not found',
      (p) => getInitiativeProjectId(Number(p.initiativeId)),
      'initiatives',
    ),
    initiativeAttachment: entityGuard(
      'initiatives',
      'Attachment not found',
      (p) => getInitiativeAttachmentProjectId(p.publicId),
      'initiatives',
    ),
  })

  .get(
    '/projects/:projectKey/initiatives',
    ({ project, query, user }) => {
      const statuses = query.status
        ? query.status
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
      return paginate(query, (window) =>
        listInitiatives(
          project.id,
          {
            statuses,
            search: query.search,
            sort: query.sort,
            dir: query.dir,
            ...window,
          },
          requireUser(user).id,
        ),
      );
    },
    {
      query: listInitiativesQuery,
      permission: ['initiatives', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativePageResponse, ...commonErrors },
      detail: {
        summary: 'List initiatives',
        description: "List a project's initiatives.",
        ...mcpTool('list_initiatives'),
      },
    },
  )

  .get(
    '/projects/:projectKey/initiatives/favorites',
    ({ project, user }) => listFavoriteInitiatives(project.id, requireUser(user).id),
    {
      permission: ['initiatives', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativeOptionListResponse, ...accessErrors },
      detail: {
        summary: 'List favorite initiatives',
        description: "List the caller's favorite initiatives in a project.",
      },
    },
  )

  // Fills the initiative picker on an issue. Read under work items: linking an issue
  // needs the titles, not the initiative pages the `initiatives` resource gates.
  .get(
    '/projects/:projectKey/initiatives/options',
    async ({ project, query }) => listInitiativeOptions(project.id, query),
    {
      query: initiativeOptionsQuery,
      permission: ['work_items', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativeOptionListResponse, ...commonErrors },
      detail: {
        summary: 'List initiative options',
        description: 'The initiatives an issue can be linked to: id, title and status.',
      },
    },
  )

  .get(
    '/projects/:projectKey/initiatives/counts',
    async ({ project }) => initiativeStatusCounts(project.id),
    {
      permission: ['initiatives', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativeCountsResponse, ...commonErrors },
      detail: {
        summary: 'Initiative status counts',
        description: "Per-status initiative counts for a project, for the list's tabs.",
      },
    },
  )

  .post(
    '/projects/:projectKey/initiatives',
    async ({ project, body, user, set }) => {
      set.status = 201;
      return createInitiative(project.id, body, requireUser(user).id);
    },
    {
      body: createInitiativeBody,
      permission: ['initiatives', 'create'],
      feature: 'initiatives',
      response: { 201: InitiativeResponse, ...commonErrors },
      detail: {
        summary: 'Create an initiative',
        description: 'Create an initiative in a project.',
        ...mcpTool('create_initiative'),
      },
    },
  )

  // The command palette's search. This route comes before /initiatives/:initiativeId so
  // the static "search" segment wins over the numeric param.
  .get(
    '/initiatives/search',
    async ({ user, query }) => {
      // An archived project stays readable, so its own initiatives are found once it is
      // named; the search over every project leaves it out, as the issue search does.
      const ids = await readableProjectIds(requireUser(user).id, [['initiatives', 'read']], {
        includeArchived: query.projectId != null,
      });
      return searchInitiativesInProjects(
        ids.filter((id) => query.projectId == null || id === query.projectId),
        query.q,
      );
    },
    {
      query: searchInitiativesQuery,
      response: { 200: InitiativeSearchHitListResponse, ...errors(400, 401) },
      detail: {
        summary: 'Search initiatives in all projects',
        description:
          'Search the initiatives of every project you can read them in by title, the 20 most ' +
          'recently updated first. projectId narrows the search to one project.',
        ...requiresPermission(['initiatives', 'read']),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId',
    async ({ params, user }) => {
      const found = await getInitiative(params.initiativeId, requireUser(user).id);
      if (!found) throw new HttpError(404, 'Initiative not found');
      return found;
    },
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 200: InitiativeResponse, ...commonErrors },
      detail: {
        summary: 'Get an initiative',
        description: 'Get an initiative by id.',
        ...mcpTool('get_initiative'),
      },
    },
  )

  // Favorites are the caller's own, so reading the initiative is enough to mark one.
  .put(
    '/initiatives/:initiativeId/favorite',
    async ({ params, user }) => {
      await addFavoriteInitiative(params.initiativeId, requireUser(user).id);
      return noContent();
    },
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Favorite an initiative',
        description: "Add an initiative to the caller's favorites.",
      },
    },
  )

  .delete(
    '/initiatives/:initiativeId/favorite',
    async ({ params, user }) => {
      await removeFavoriteInitiative(params.initiativeId, requireUser(user).id);
      return noContent();
    },
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Unfavorite an initiative',
        description: "Remove an initiative from the caller's favorites.",
      },
    },
  )

  .patch(
    '/initiatives/:initiativeId',
    async ({ params, body, user }) => {
      const actorUserId = requireUser(user).id;
      const updated = await updateInitiative(params.initiativeId, body, actorUserId);
      if (!updated) throw new HttpError(404, 'Initiative not found');
      return updated;
    },
    {
      params: initiativeParams,
      body: updateInitiativeBody,
      initiative: 'edit',
      response: { 200: InitiativeResponse, ...commonErrors },
      detail: {
        summary: 'Update an initiative',
        description: 'Update an initiative. labelIds replaces its labels.',
        ...mcpTool('update_initiative'),
      },
    },
  )

  .delete(
    '/initiatives/:initiativeId',
    async ({ params }) => {
      // The rows cascade with the initiative; the stored bytes do not, so they are
      // read while they still exist and dropped afterwards.
      const keys = await initiativeAttachmentKeys(params.initiativeId);
      await deleteInitiative(params.initiativeId);
      await deleteObjects(keys);
      return noContent();
    },
    {
      params: initiativeParams,
      initiative: 'delete',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete an initiative',
        description: 'Permanently delete an initiative.',
        ...mcpTool('delete_initiative'),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId/feed',
    async ({ params, query }) => {
      const limit = query.limit != null ? Number(query.limit) : undefined;
      let before = null;
      if (query.cursor) {
        try {
          before = JSON.parse(query.cursor);
        } catch {
          // Ignore a malformed cursor and serve the first page.
        }
      }
      return listFeed(params.initiativeId, { before, limit });
    },
    {
      params: initiativeParams,
      query: initiativeFeedQuery,
      initiative: 'read',
      response: { 200: FeedPageResponse, ...commonErrors },
      detail: {
        summary: 'Get an initiative feed',
        description: "Get an initiative's activity feed.",
        ...mcpTool('list_initiative_activity'),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId/report',
    // The report names issues and totals them per assignee and label, so it also needs
    // work item read, as the cycle report does.
    async ({ params, projectId, user }) => {
      await assertPermission(projectId, user, 'work_items', 'read');
      return getInitiativeReport(params.initiativeId);
    },
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 200: InitiativeReportResponse, ...commonErrors },
      detail: {
        summary: 'Get an initiative report',
        description:
          "An initiative's progress, read now. summary counts the linked issues that are not " +
          'canceled and how many are completed; people and labels give the same per assignee ' +
          'and per label. Every count gives issues and story points. burnup gives scope, ' +
          "started and completed per day from the initiative's start, with a completion date " +
          'forecast from the closing rate of the last 4 weeks and the target date. ' +
          'timeInColumns gives the average days a completed issue spent in each started ' +
          'column and the cycle time. waiting lists the open issues longest in a started ' +
          'column. workload gives story points and estimate minutes per assignee. logged ' +
          "gives the minutes logged on each assignee's issues, by anyone, against the " +
          'estimate of those issues.',
        ...mcpTool('get_initiative_report'),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId/attachments',
    async ({ params }) => (await listInitiativeAttachments(params.initiativeId)).map(attachmentDto),
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 200: AttachmentListResponse, ...commonErrors },
      detail: {
        summary: 'List initiative attachments',
        description: "List an initiative's attachments.",
        ...mcpTool('list_initiative_attachments'),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId/images',
    async ({ params }) =>
      viewAttachments(await listInitiativeAttachments(params.initiativeId), attachmentDto),
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 200: ViewAttachmentsResponse, ...commonErrors },
      detail: {
        summary: 'View the images of an initiative',
        description:
          `Show the images attached to an initiative: ${VIEWABLE_IMAGES}. ` +
          'Other attachments are returned in `others` with their url.',
        ...mcpImageTool('view_initiative_images'),
      },
    },
  )

  // Accepts a multipart form with a single "file" field, stores the bytes in the
  // object store, and records the metadata.
  .post(
    '/initiatives/:initiativeId/attachments',
    async ({ params, body, set, projectId }) => {
      const file = body.file;
      if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded (form field "file")');
      if (file.size === 0) throw new HttpError(400, 'Uploaded file is empty');

      const filename = safeAttachmentFilename(file.name);
      const contentType = file.type || 'application/octet-stream';
      await assertAttachmentUploadAllowed(projectId, file.size, contentType);

      const key = attachmentObjectKey(projectId, 'initiatives', params.initiativeId, filename);
      await storeAttachmentObject(key, Buffer.from(await file.arrayBuffer()), contentType);

      let row;
      try {
        row = await createInitiativeAttachment({
          projectId,
          initiativeId: params.initiativeId,
          s3Key: key,
          filename,
          contentType,
          sizeBytes: file.size,
        });
      } catch (error) {
        await deleteAttachmentObject(key);
        throw error;
      }
      set.status = 201;
      return attachmentDto(row);
    },
    {
      params: initiativeParams,
      body: uploadAttachmentBody,
      initiative: 'edit',
      response: { 201: AttachmentResponse, ...commonErrors, ...errors(413, 502) },
      detail: { summary: 'Upload an initiative attachment' },
    },
  )

  .delete(
    '/initiative-attachments/:publicId',
    async ({ params }) => {
      const row = await deleteInitiativeAttachment(params.publicId);
      if (!row) throw new HttpError(404, 'Attachment not found');
      await removeInitiativeAttachmentEmbeds(row.initiativeId, row.publicId);
      // Row is already gone; a failed object delete only orphans bytes, so don't
      // fail the request over it.
      await deleteAttachmentObject(row.s3Key);
      return noContent();
    },
    {
      params: publicIdParams,
      initiativeAttachment: 'delete',
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete an initiative attachment' },
    },
  )

  // Public download/preview URL, like the issue attachment one: unauthenticated so
  // it works in <img>/<video> tags, addressed by an unguessable uuid, and served
  // with the headers that keep attacker-controlled bytes inert.
  .get(
    '/initiative-attachments/:publicId/raw',
    async ({ params, query, request }) => {
      const row = await getInitiativeAttachment(params.publicId);
      if (!row || (await inLockedWorkspace(() => getInitiativeAttachmentProjectId(row.publicId)))) {
        throw new HttpError(404, 'Attachment not found');
      }

      return attachmentObjectResponse({
        s3Key: row.s3Key,
        contentType: row.contentType,
        filename: row.filename,
        request,
        download: query.download != null,
      });
    },
    {
      params: publicIdParams,
      query: rawAttachmentQuery,
      // Public route: no 401/403, and a raw Response Elysia cannot type.
      response: { ...errors(400, 404) },
      detail: { summary: 'Download or preview an initiative attachment (public, no auth)' },
    },
  );
