import { Elysia, t } from 'elysia';
import { getIssueProjectId } from '#modules/issues/service';
import { authContext } from '#shared/auth-context';
import { entityGuard } from '#shared/guards';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { commonErrors } from '#shared/responses';
import {
  commentBody,
  commentParams,
  CommentResponse,
  issueParams,
  pageQuery,
  projectQuery,
} from './model';
import { addComment, changeComment, listComments } from './service';

function scope(issueId: number, projectId: number, expected: number) {
  if (projectId !== expected) throw new HttpError(404, 'Issue not found');
  return { issueId, projectId };
}

export const internalCommentRoutes = new Elysia({
  name: 'internal-comments',
  detail: { tags: ['Issues'] },
  prefix: '/issues/:issueId/internal-comments',
})
  .use(authContext)
  .macro({
    internalComment: entityGuard('internal_comments', 'Issue not found', (p) =>
      getIssueProjectId(Number(p.issueId)),
    ),
  })
  .get(
    '',
    ({ params, projectId, query, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return listComments(scope(params.issueId, projectId, query.projectId), query.before);
    },
    {
      internalComment: 'read',
      params: issueParams,
      query: pageQuery,
      response: {
        200: t.Object({ items: t.Array(CommentResponse), rev: t.String() }),
        ...commonErrors,
      },
      detail: { summary: 'List internal comments, newest first' },
    },
  )
  .post(
    '',
    async ({ params, projectId, query, body, user, set }) => {
      set.status = 201;
      return addComment(
        scope(params.issueId, projectId, query.projectId),
        user!.id,
        user!.name,
        body.body,
      );
    },
    {
      internalComment: 'create',
      params: issueParams,
      query: projectQuery,
      body: commentBody,
      response: { 201: CommentResponse, ...commonErrors },
      detail: { summary: 'Write an internal comment without notifying participants' },
    },
  )
  .patch(
    '/:commentId',
    ({ params, projectId, query, body, user }) =>
      changeComment(
        scope(params.issueId, projectId, query.projectId),
        params.commentId,
        user!.id,
        body.body,
      ),
    {
      internalComment: 'create',
      params: commentParams,
      query: projectQuery,
      body: commentBody,
      response: { 200: CommentResponse, ...commonErrors },
      detail: { summary: 'Edit your internal comment' },
    },
  )
  .delete(
    '/:commentId',
    async ({ params, projectId, query, user }) => {
      await changeComment(
        scope(params.issueId, projectId, query.projectId),
        params.commentId,
        user!.id,
        null,
      );
      return noContent();
    },
    {
      internalComment: 'create',
      params: commentParams,
      query: projectQuery,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete your internal comment' },
    },
  );
