import { Elysia, t, type DocumentDecoration } from 'elysia';
import { mcpImageTool, mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { guards, requiresPermission } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { assertPermission, readableProjectIds, requireUser } from '#shared/access';
import { projectWorkspaceId } from '@repo/db';
import { HttpError, PG_INT_MAX } from '#shared/lib';
import { isMcpRequest } from '#shared/mcp-request';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import { addFavorite, removeFavorite } from '#modules/favorites/service';
import { listWorkspacePeople, seesWorkspace } from '#modules/workspaces/service';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { paginate } from '#shared/pagination';
import { deleteObjects } from '@repo/storage';
import {
  AttachmentResponse,
  AttachmentListResponse,
  AttachmentUploadUrlResponse,
  createAttachmentUploadBody,
  publicIdParams,
  rawAttachmentQuery,
  uploadAttachmentBody,
  ViewAttachmentsResponse,
} from '#modules/attachments/model';
import {
  assertAttachmentFileAllowed,
  assertInitiativeStorageCapacity,
  workspaceAttachmentObjectKey,
  attachmentObjectResponse,
  deleteAttachmentObject,
  safeAttachmentFilename,
  storeAttachmentObject,
  viewAttachments,
  VIEWABLE_IMAGES,
} from '#modules/attachments/storage';
import { inferAttachmentContentType, mintAttachmentUpload } from '#modules/attachments/uploads';
import { CommentReactionResponse, addReactionBody, reactionParams } from '#modules/issues/model';
import { addReaction, removeReaction } from '#modules/issues/reactions';
import {
  FeedPageResponse,
  InitiativeCommentResponse,
  InitiativePermissionsResponse,
  InitiativeGroupListResponse,
  InitiativeLabelOptionsResponse,
  InitiativeOptionListResponse,
  InitiativeOwnerOptionListResponse,
  InitiativePageResponse,
  InitiativeProgressResponse,
  InitiativeReportResponse,
  InitiativeResponse,
  InitiativeSearchHitListResponse,
  InitiativeListResponse,
  LinkableInitiativeListResponse,
  awaitingInitiativesQuery,
  createInitiativeBody,
  createInitiativeCommentBody,
  createWorkspaceInitiativeBody,
  homeInitiativeGroupsQuery,
  initiativeCommentParams,
  initiativeFeedQuery,
  initiativeGroupsQuery,
  initiativeLabelOptionsQuery,
  initiativeOptionsQuery,
  initiativeParams,
  linkableInitiativesQuery,
  listHomeInitiativesQuery,
  listInitiativesQuery,
  ownerOptionsQuery,
  searchInitiativesQuery,
  updateInitiativeBody,
  updateInitiativeCommentBody,
  workspaceInitiativesParams,
} from './model';
import {
  createInitiative,
  deleteInitiative,
  getInitiative,
  homeScope,
  initiativeLabelOptions,
  listInitiativeGroups,
  listInitiativeOptions,
  listInitiatives,
  listInitiativesAwaitingOwner,
  pickInitiatives,
  projectPlace,
  projectScope,
  searchInitiatives,
  updateInitiative,
  type InitiativeSort,
} from './service';
import {
  createInitiativeComment,
  deleteInitiativeComment,
  getInitiativeCommentRef,
  updateInitiativeComment,
} from './comments';
import {
  assertCommentsOnInitiative,
  assertInitiativeAction,
  assertCreatesInitiative,
  assertReadsInitiatives,
  getInitiativeOwner,
  seesInitiativeOf,
  initiativeGuard,
  initiativeIssueProjects,
  initiativePermissions,
} from './access';
import {
  createInitiativeAttachment,
  deleteInitiativeAttachment,
  getInitiativeAttachment,
  getInitiativeAttachmentOwner,
  initiativeAttachmentKeys,
  listInitiativeAttachments,
  removeInitiativeAttachmentEmbeds,
  type InitiativeAttachmentRow,
} from './attachments';
import { internalCommentProjects } from '#modules/issues/internal-comments';
import { listFeed, type FeedCursor } from './activity';
import { getInitiativeProgress, getInitiativeReport } from './report';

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

function list(value?: string): string[] | undefined {
  const items = value
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items?.length ? items : undefined;
}

function ids(value?: string): number[] | null {
  const items = list(value)
    ?.map(Number)
    .filter((n) => Number.isInteger(n));
  return items ?? null;
}

type FilterQuery = {
  status?: string;
  search?: string;
  owner?: string;
  priority?: string;
  label?: string;
  health?: string;
  team?: string;
  sort?: InitiativeSort;
  dir?: 'asc' | 'desc';
};

function filterOf(query: FilterQuery) {
  return {
    statuses: list(query.status),
    search: query.search,
    owners: list(query.owner),
    priorities: list(query.priority),
    labels: list(query.label),
    healths: list(query.health),
    teams: list(query.team),
    sort: query.sort,
    dir: query.dir,
  };
}

// A cursor that does not parse, or parses to something other than a nextCursor, is
// ignored and the first page is served.
function feedCursor(raw?: string): FeedCursor | null {
  if (!raw) return null;
  let cursor: Partial<FeedCursor> | null;
  try {
    cursor = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof cursor !== 'object' || cursor === null) return null;
  const { ts, id } = cursor;
  if (typeof ts !== 'string' || typeof id !== 'number') return null;
  return Number.isInteger(id) && id > 0 && id <= PG_INT_MAX ? { ts, id } : null;
}

const GROUP_PAGE_SIZE = 25;

export const initiativeRoutes = new Elysia({
  name: 'initiatives',
  detail: { tags: ['Initiatives'] },
})
  .use(authContext)
  .use(guards)
  // Guard for routes that address an initiative by its own id (no :projectKey in
  // the path). Set `initiative: "<action>"` in the route options.
  .macro({
    initiative: initiativeGuard('Initiative not found', (p) =>
      getInitiativeOwner(Number(p.initiativeId)),
    ),
    initiativeAttachment: initiativeGuard('Attachment not found', (p) =>
      getInitiativeAttachmentOwner(p.publicId),
    ),
    initiativeComment(_enabled: boolean) {
      return {
        detail: requiresPermission(['initiatives', 'edit']) as DocumentDecoration,
        async resolve({ params, user, request }) {
          const owner = await getInitiativeOwner(
            Number((params as { initiativeId: string }).initiativeId),
          );
          if (!owner) throw new HttpError(404, 'Initiative not found');
          await assertCommentsOnInitiative(owner, user, request);
          return { initiativeOwner: owner };
        },
      };
    },
    // A comment by its id: 'react' takes commenting; 'edit' is the author's alone; 'delete' is
    // the author's, or of whoever edits the initiative.
    initiativeCommentEntry(action: 'react' | 'edit' | 'delete') {
      return {
        detail: requiresPermission(['initiatives', 'edit']) as DocumentDecoration,
        async resolve({ params, user, request }) {
          const ref = await getInitiativeCommentRef(
            Number((params as { commentId: string }).commentId),
          );
          if (!ref) throw new HttpError(404, 'Comment not found');
          await assertCommentsOnInitiative(ref.owner, user, request);
          const own = ref.actorUserId === requireUser(user).id;
          if (action === 'edit' && !own)
            throw new HttpError(403, 'Only the author can change a comment');
          if (action === 'delete' && !own)
            await assertInitiativeAction(ref.owner, user, 'edit', request, 'Comment not found');
          return { initiativeOwner: ref.owner };
        },
      };
    },
  })

  .get(
    '/projects/:projectKey/initiatives',
    async ({ project, query, user, request }) => {
      const userId = requireUser(user).id;
      const scope = await projectScope(project.id, userId, request.headers);
      return paginate(query, (window) =>
        listInitiatives(scope, { ...filterOf(query), ...window }, userId),
      );
    },
    {
      query: listInitiativesQuery,
      permission: ['initiatives', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativePageResponse, ...commonErrors },
      detail: {
        summary: 'List initiatives',
        description:
          "List a project's initiatives: those holding its issues, and those its team leads " +
          "that hold no issue of the team's open projects.",
        ...mcpTool('list_initiatives'),
      },
    },
  )

  .get(
    '/projects/:projectKey/initiatives/groups',
    async ({ project, query, user, request }) => {
      const userId = requireUser(user).id;
      const scope = await projectScope(project.id, userId, request.headers);
      return listInitiativeGroups(
        scope,
        query.group ?? 'status',
        { ...filterOf(query), limit: query.pageSize ?? GROUP_PAGE_SIZE },
        userId,
      );
    },
    {
      query: initiativeGroupsQuery,
      permission: ['initiatives', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativeGroupListResponse, ...commonErrors },
      detail: {
        summary: 'List initiatives in groups',
        description:
          "The first page of each group of a project's initiatives: by status unless " +
          '`group` names another field. Lists active, planned and proposed initiatives, or ' +
          'the statuses `status` names. Load more of one group from the paged list, ' +
          'filtered by its key.',
      },
    },
  )

  // Fills the initiative filters and widgets of a project. Read under work items: they
  // need the titles, not the initiative pages the `initiatives` resource gates.
  .get(
    '/projects/:projectKey/initiatives/options',
    async ({ project, query }) =>
      listInitiativeOptions(project.id, {
        search: query.search,
        include: ids(query.include) ?? [],
      }),
    {
      query: initiativeOptionsQuery,
      permission: ['work_items', 'read'],
      feature: 'initiatives',
      response: { 200: InitiativeOptionListResponse, ...commonErrors },
      detail: {
        summary: 'List initiative options',
        description:
          'The open initiatives of a project, as its list has them: id, title and status.',
      },
    },
  )

  .post(
    '/projects/:projectKey/initiatives',
    async ({ project, body, user, set, request }) => {
      set.status = 201;
      return createInitiative(
        await projectPlace(project.id),
        body,
        requireUser(user).id,
        request.headers,
      );
    },
    {
      body: createInitiativeBody,
      permission: ['initiatives', 'create'],
      feature: 'initiatives',
      response: { 201: InitiativeResponse, ...commonErrors },
      detail: {
        summary: 'Create an initiative',
        description: "Create an initiative in a project, led by the project's team.",
        ...mcpTool('create_initiative'),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/initiatives',
    async ({ params, query, user, request }) => {
      const userId = requireUser(user).id;
      const scope = await homeScope(params.workspaceId, userId, ids(query.ids), request.headers);
      return paginate(query, (window) =>
        listInitiatives(scope, { ...filterOf(query), ...window }, userId),
      );
    },
    {
      params: workspaceInitiativesParams,
      query: listHomeInitiativesQuery,
      response: { 200: InitiativePageResponse, ...commonErrors },
      detail: {
        summary: 'List the initiatives of a workspace',
        description:
          'The initiatives of the workspace you see: those of the teams whose projects you ' +
          'read them in, those holding issues of these projects, and the global ones.',
        ...requiresPermission(['initiatives', 'read']),
        ...mcpTool('list_workspace_initiatives'),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/initiatives/groups',
    async ({ params, query, user, request }) => {
      const userId = requireUser(user).id;
      const scope = await homeScope(params.workspaceId, userId, ids(query.ids), request.headers);
      return listInitiativeGroups(
        scope,
        query.group ?? 'status',
        { ...filterOf(query), limit: query.pageSize ?? GROUP_PAGE_SIZE },
        userId,
      );
    },
    {
      params: workspaceInitiativesParams,
      query: homeInitiativeGroupsQuery,
      response: { 200: InitiativeGroupListResponse, ...commonErrors },
      detail: {
        summary: 'List the initiatives of a workspace in groups',
        description:
          'The first page of each group of the workspace’s initiatives, as the project ' +
          'groups route gives them.',
        ...requiresPermission(['initiatives', 'read']),
      },
    },
  )

  // Home's "For you" tab lists these beside the issues that wait for the viewer.
  .get(
    '/workspaces/:workspaceId/initiatives/awaiting',
    async ({ params, query, user, request }) => {
      const userId = requireUser(user).id;
      const scope = await homeScope(params.workspaceId, userId, null, request.headers);
      return listInitiativesAwaitingOwner(scope, userId, query.dueTo);
    },
    {
      params: workspaceInitiativesParams,
      query: awaitingInitiativesQuery,
      response: { 200: InitiativeListResponse, ...commonErrors },
      detail: {
        summary: 'List the initiatives that wait for you',
        description:
          'The open initiatives of the workspace you own that are off track or whose target ' +
          'date is on or before dueTo, the soonest target first.',
        ...requiresPermission(['initiatives', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/initiatives/permissions',
    async ({ params, user, request }) => {
      const userId = requireUser(user).id;
      if (!(await seesWorkspace(params.workspaceId, userId))) {
        throw new HttpError(404, 'Workspace not found');
      }
      return initiativePermissions(params.workspaceId, userId, request.headers);
    },
    {
      params: workspaceInitiativesParams,
      response: { 200: InitiativePermissionsResponse, ...accessErrors },
      detail: {
        summary: 'Your permissions on initiatives',
        description:
          'Whether you read initiatives in the workspace, whether you create, edit and delete ' +
          'its global initiatives, and the teams you create initiatives for.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/initiatives/owners/options',
    async ({ params, query, user, request }) => {
      await assertReadsInitiatives(params.workspaceId, user, request);
      return listWorkspacePeople(params.workspaceId, query.search);
    },
    {
      params: workspaceInitiativesParams,
      query: ownerOptionsQuery,
      response: { 200: InitiativeOwnerOptionListResponse, ...commonErrors },
      detail: {
        summary: 'List the people of the workspace, with whether each may own an initiative',
        description:
          'The people of the workspace, by name. A deactivated account is listed with ' +
          '`active` false: it may not be made the owner.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/initiatives/labels/options',
    async ({ params, query, user, request }) => {
      const userId = requireUser(user).id;
      await assertReadsInitiatives(params.workspaceId, user, request);
      let teamId = query.teamId ?? null;
      if (query.initiativeId != null) {
        const owner = await getInitiativeOwner(query.initiativeId);
        if (
          !owner ||
          owner.workspaceId !== params.workspaceId ||
          !(await seesInitiativeOf(owner, userId, request.headers))
        ) {
          throw new HttpError(404, 'Initiative not found');
        }
        teamId = owner.teamId;
      }
      return initiativeLabelOptions(
        params.workspaceId,
        userId,
        { teamId, initiativeId: query.initiativeId ?? null },
        request.headers,
      );
    },
    {
      params: workspaceInitiativesParams,
      query: initiativeLabelOptionsQuery,
      response: { 200: InitiativeLabelOptionsResponse, ...commonErrors },
      detail: {
        summary: 'List the labels an initiative may take',
        description:
          'The labels of the projects of its lead team and of the projects holding its issues, ' +
          'in the projects you read issues in, with their groups, and the labels it has.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/initiatives/linkable',
    async ({ params, query, user, request }) => {
      const userId = requireUser(user).id;
      if (query.projectId != null) {
        await assertPermission(query.projectId, user, 'work_items', 'read');
        if ((await projectWorkspaceId(query.projectId)) !== params.workspaceId)
          throw new HttpError(404, 'Project not found');
      } else {
        await assertReadsInitiatives(params.workspaceId, user, request);
      }
      return pickInitiatives(params.workspaceId, userId, query, request.headers);
    },
    {
      params: workspaceInitiativesParams,
      query: linkableInitiativesQuery,
      response: { 200: LinkableInitiativeListResponse, ...commonErrors },
      detail: {
        summary: 'List the initiatives an issue can join',
        description:
          'The open initiatives of the workspace an issue can be added to, most recently ' +
          'active first. Without search, the 5 of the project projectId names, or of the ' +
          'workspace; a search, up to 20, runs over every one you see and those of the project.',
        ...requiresPermission(['work_items', 'read']),
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/initiatives',
    async ({ params, body, user, set, request }) => {
      const { teamId = null, ...input } = body;
      await assertCreatesInitiative(params.workspaceId, teamId, user, request);
      set.status = 201;
      return createInitiative(
        { workspaceId: params.workspaceId, teamId },
        input,
        requireUser(user).id,
        request.headers,
      );
    },
    {
      params: workspaceInitiativesParams,
      body: createWorkspaceInitiativeBody,
      response: { 201: InitiativeResponse, ...commonErrors },
      detail: {
        summary: 'Create an initiative of a workspace',
        description:
          'Create an initiative led by teamId, which takes a role that creates initiatives in ' +
          'a project of that team. Without teamId it is a global initiative of the workspace, ' +
          'which takes an owner or admin of the workspace or a role granting global ' +
          'initiatives. It holds issues of any project of the workspace.',
        ...requiresPermission(['initiatives', 'create']),
        ...mcpTool('create_global_initiative'),
      },
    },
  )

  // The command palette's search. This route comes before /initiatives/:initiativeId so
  // the static "search" segment wins over the numeric param.
  .get(
    '/initiatives/search',
    async ({ user, query }) => {
      const userId = requireUser(user).id;
      // An archived project stays readable, so its initiatives are found once it is named;
      // the search over every workspace leaves it out, as the issue search does.
      const readable = await readableProjectIds(userId, [['initiatives', 'read']], {
        includeArchived: query.projectId != null,
      });
      if (query.projectId != null && !readable.includes(query.projectId)) return [];
      return searchInitiatives(userId, readable, query.q, query.projectId);
    },
    {
      query: searchInitiativesQuery,
      response: { 200: InitiativeSearchHitListResponse, ...errors(400, 401) },
      detail: {
        summary: 'Search initiatives in all projects',
        description:
          'Search by title the initiatives you see in every workspace, the 20 most recently ' +
          'updated first. projectId narrows the search to that project’s list.',
        ...requiresPermission(['initiatives', 'read']),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId',
    async ({ params, user, request }) => {
      const found = await getInitiative(params.initiativeId, requireUser(user).id, request.headers);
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
      await addFavorite(requireUser(user).id, 'initiative', params.initiativeId);
      return noContent();
    },
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Favorite an initiative',
        description: "Add an initiative to the caller's favorites. A new favorite goes last.",
      },
    },
  )

  .delete(
    '/initiatives/:initiativeId/favorite',
    async ({ params, user }) => {
      await removeFavorite(requireUser(user).id, 'initiative', params.initiativeId);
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
    async ({ params, body, user, initiativeOwner, request }) => {
      const actorUserId = requireUser(user).id;
      if (body.teamId !== undefined && body.teamId !== initiativeOwner.teamId) {
        await assertCreatesInitiative(initiativeOwner.workspaceId, body.teamId, user, request);
      }
      const updated = await updateInitiative(
        params.initiativeId,
        body,
        actorUserId,
        request.headers,
      );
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
        description:
          'Update an initiative. labelIds replaces its labels. A new teamId also takes the ' +
          'right to create initiatives for that team, or global ones for null.',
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
    async ({ params, query, user, initiativeOwner, request }) => {
      const projectIds = await initiativeIssueProjects(
        initiativeOwner.workspaceId,
        requireUser(user).id,
        request.headers,
      );
      return listFeed(params.initiativeId, {
        before: feedCursor(query.cursor),
        limit: query.limit,
        projectIds,
        internalProjects: await internalCommentProjects(requireUser(user).id, projectIds),
        changesOnly: query.changes === 'true',
      });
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

  .post(
    '/initiatives/:initiativeId/comments',
    async ({ body, user, set, initiativeOwner, request }) => {
      set.status = 201;
      return createInitiativeComment(initiativeOwner, {
        actorUserId: requireUser(user).id,
        body: body.body,
        replyToId: body.replyToId,
        mcpOnly: isMcpRequest(request.headers),
      });
    },
    {
      params: initiativeParams,
      body: createInitiativeCommentBody,
      initiativeComment: true,
      response: { 201: InitiativeCommentResponse, ...commonErrors },
      detail: {
        summary: 'Add a comment to an initiative',
        description:
          'Add a comment to an initiative. Pass replyToId to reply to an existing comment of ' +
          'the initiative. @username in the body notifies that member or AI agent.',
        ...mcpTool('add_initiative_comment'),
      },
    },
  )

  .patch(
    '/initiative-comments/:commentId',
    async ({ params, body, user, initiativeOwner, request }) =>
      updateInitiativeComment(
        initiativeOwner,
        params.commentId,
        body.body,
        requireUser(user).id,
        isMcpRequest(request.headers),
      ),
    {
      params: initiativeCommentParams,
      body: updateInitiativeCommentBody,
      initiativeCommentEntry: 'edit',
      response: { 200: InitiativeCommentResponse, ...commonErrors },
      detail: {
        summary: 'Edit an initiative comment',
        description:
          "Change your own comment's text on an initiative. Members newly mentioned in the edit " +
          'are notified, and newly mentioned agents run.',
        ...mcpTool('update_initiative_comment'),
      },
    },
  )

  .delete(
    '/initiative-comments/:commentId',
    async ({ params }) => {
      await deleteInitiativeComment(params.commentId);
      return noContent();
    },
    {
      params: initiativeCommentParams,
      initiativeCommentEntry: 'delete',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete an initiative comment',
        description:
          "Delete a comment of an initiative and its replies. Another member's comment takes " +
          'the right to edit the initiative.',
        ...mcpTool('delete_initiative_comment'),
      },
    },
  )

  .post(
    '/initiative-comments/:commentId/reactions',
    async ({ params, body, user, set, initiativeOwner }) => {
      set.status = 201;
      return addReaction(params.commentId, requireUser(user).id, body.emoji, {
        initiative: initiativeOwner,
      });
    },
    {
      params: initiativeCommentParams,
      body: addReactionBody,
      initiativeCommentEntry: 'react',
      response: { 201: t.Array(CommentReactionResponse), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'React to an initiative comment',
        description:
          'Add your emoji reaction to a comment of an initiative. Pass the emoji character. ' +
          'Repeating one does nothing. Returns 409 when the comment has the maximum number of ' +
          'different emoji.',
        ...mcpTool('add_initiative_comment_reaction', { idempotentHint: true }),
      },
    },
  )

  .delete(
    '/initiative-comments/:commentId/reactions/:emoji',
    async ({ params, user }) => {
      await removeReaction(params.commentId, requireUser(user).id, params.emoji);
      return noContent();
    },
    {
      params: reactionParams,
      initiativeCommentEntry: 'react',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Remove a reaction from an initiative comment',
        description:
          'Remove your emoji reaction from a comment of an initiative. Removing one that is not ' +
          'there does nothing.',
        ...mcpTool('remove_initiative_comment_reaction', { destructiveHint: false }),
      },
    },
  )

  .get(
    '/initiatives/:initiativeId/progress',
    async ({ params, initiativeOwner, user, request }) => {
      const userId = requireUser(user).id;
      const [found, visible] = await Promise.all([
        getInitiative(params.initiativeId, userId, request.headers),
        initiativeIssueProjects(initiativeOwner.workspaceId, userId, request.headers),
      ]);
      if (!found) throw new HttpError(404, 'Initiative not found');
      return {
        initiative: found,
        ...(await getInitiativeProgress(params.initiativeId, visible)),
      };
    },
    {
      params: initiativeParams,
      initiative: 'read',
      response: { 200: InitiativeProgressResponse, ...commonErrors },
      detail: {
        summary: "Get an initiative's progress",
        description:
          'The initiative with the summary and the burnup of its report, as a dashboard shows ' +
          'them. Needs work item read in a project of its issues, as the report does.',
      },
    },
  )

  .get(
    '/initiatives/:initiativeId/report',
    // The report names issues and totals them per assignee and label, so it reads the
    // issues of the projects where the reader has work item read, as the cycle report does.
    async ({ params, initiativeOwner, user, request }) => {
      const visible = await initiativeIssueProjects(
        initiativeOwner.workspaceId,
        requireUser(user).id,
        request.headers,
      );
      return getInitiativeReport(params.initiativeId, visible);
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
          'estimate of those issues. Labels and columns belong to one project, so labels, the ' +
          'columns of timeInColumns and waiting are empty while the issues are in several ' +
          'projects.',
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
    async ({ params, body, set, initiativeOwner }) => {
      const file = body.file;
      if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded (form field "file")');
      if (file.size === 0) throw new HttpError(400, 'Uploaded file is empty');

      const filename = safeAttachmentFilename(file.name);
      const contentType = file.type || 'application/octet-stream';
      const { workspaceId } = initiativeOwner;
      await assertAttachmentFileAllowed(file.size, contentType);
      await assertInitiativeStorageCapacity(workspaceId, file.size);

      const key = workspaceAttachmentObjectKey(
        workspaceId,
        'initiatives',
        params.initiativeId,
        filename,
      );
      await storeAttachmentObject(key, Buffer.from(await file.arrayBuffer()), contentType);

      let row;
      try {
        row = await createInitiativeAttachment({
          workspaceId,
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

  .post(
    '/initiatives/:initiativeId/attachments/upload-url',
    async ({ params, body, set, initiativeOwner, user, request }) => {
      const filename = safeAttachmentFilename(body.filename);
      const contentType = inferAttachmentContentType(filename, body.contentType);
      const sizeBytes = body.sizeBytes ?? 1;
      await assertAttachmentFileAllowed(sizeBytes, contentType);
      await assertInitiativeStorageCapacity(initiativeOwner.workspaceId, sizeBytes);
      const upload = await mintAttachmentUpload({
        target: {
          kind: 'initiative',
          workspaceId: initiativeOwner.workspaceId,
          initiativeId: params.initiativeId,
        },
        userId: requireUser(user).id,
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
      params: initiativeParams,
      body: createAttachmentUploadBody,
      initiative: 'edit',
      response: { 201: AttachmentUploadUrlResponse, ...commonErrors, ...errors(413) },
      detail: {
        summary: 'Create a signed upload URL for an initiative attachment',
        description:
          'Create a short-lived, single-use upload URL bound to the file `sha256` to attach a ' +
          'local file to an initiative without base64. Upload raw file bytes directly with ' +
          '`curl -fsS -T /path/to/file "<uploadUrl>"` (or ' +
          '`curl -fsS --data-binary @/path/to/file "<uploadUrl>"`).',
        ...mcpTool('create_initiative_attachment_upload'),
      },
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
      const owner = row && (await getInitiativeAttachmentOwner(row.publicId));
      if (!row || !owner || (await lockedWorkspaceIds()).has(owner.workspaceId)) {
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
