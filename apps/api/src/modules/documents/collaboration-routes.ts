import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { requireUser } from '#shared/access';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { noContent } from '#shared/http';
import { mcpTool } from '#mcp/generate';
import { addReactionBody, CommentReactionResponse } from '#modules/issues/model';
import { documentGuards } from './guards';
import { projectSpace } from './space';
import { openDocumentSession, getDocumentSteps, saveDocumentSteps } from './collaboration';
import {
  addDocumentComment,
  addDocumentCommentReaction,
  deleteDocumentComment,
  listDocumentComments,
  listDocumentThreadsForUser,
  removeDocumentCommentReaction,
  updateDocumentComment,
} from './comments';
import {
  collaborationQuery,
  collaborationSaveBody,
  collaborationSaveResponse,
  collaborationSessionResponse,
  collaborationStepsResponse,
  documentParams,
  documentCommentParams,
  documentCommentReactionParams,
  documentCommentBody,
  documentCommentUpdateBody,
  documentCommentResponse,
  documentThreadForYouResponse,
} from './model';

export const documentCollaborationRoutes = new Elysia({
  name: 'document-collaboration',
  detail: { tags: ['Documents'] },
})
  .use(authContext)
  .use(guards)
  .use(documentGuards)
  .get(
    '/projects/:projectKey/documents/for-you',
    ({ project, user }) =>
      listDocumentThreadsForUser([projectSpace(project)], requireUser(user).id),
    {
      permission: ['documents', 'read'],
      feature: 'documents',
      response: { 200: t.Array(documentThreadForYouResponse), ...accessErrors },
      detail: {
        summary: 'List comment threads that wait for you',
        description:
          'Open threads on live pages you can open where the last message is someone ' +
          "else's and the thread mentions you or you wrote in it. Newest first.",
      },
    },
  )
  .post(
    '/documents/:documentId/session',
    ({ docs, params, user }) =>
      openDocumentSession(docs.space, params.documentId, requireUser(user).id),
    {
      document: 'edit',
      params: documentParams,
      response: { 200: collaborationSessionResponse, ...commonErrors, ...errors(409) },
      detail: { summary: 'Join a collaborative document session' },
    },
  )
  .get(
    '/documents/:documentId/steps',
    ({ docs, params, user, query }) =>
      getDocumentSteps(
        docs.space,
        params.documentId,
        requireUser(user).id,
        query.epoch,
        query.version,
      ),
    {
      document: 'read',
      params: documentParams,
      query: collaborationQuery,
      response: { 200: collaborationStepsResponse, ...commonErrors, ...errors(409) },
      detail: { summary: 'Receive collaborative document changes' },
    },
  )
  .post(
    '/documents/:documentId/steps',
    ({ docs, params, user, body }) =>
      saveDocumentSteps(docs.space, params.documentId, requireUser(user).id, body),
    {
      document: 'edit',
      params: documentParams,
      body: collaborationSaveBody,
      response: { 200: collaborationSaveResponse, ...commonErrors, ...errors(409) },
      detail: { summary: 'Save and rebase collaborative document changes' },
    },
  )
  .get(
    '/documents/:documentId/comments',
    ({ docs, params, user }) =>
      listDocumentComments(docs.space, params.documentId, requireUser(user).id),
    {
      document: 'read',
      params: documentParams,
      response: { 200: t.Array(documentCommentResponse), ...commonErrors },
      detail: {
        summary: 'Read document comment threads',
        description:
          "List a document's comments, oldest first. A reply has the id of its thread's first " +
          'comment in `parentId`. `quote` is the text the ' +
          'thread is about, empty for a thread on the whole document. `resolvedAt` is set on a ' +
          'resolved thread.',
        ...mcpTool('list_document_comments'),
      },
    },
  )
  .post(
    '/documents/:documentId/comments',
    ({ docs, params, user, body, set }) => {
      set.status = 201;
      return addDocumentComment(docs.space, params.documentId, requireUser(user).id, body);
    },
    {
      document: 'edit',
      params: documentParams,
      body: documentCommentBody,
      response: { 201: t.Object({ id: t.String() }), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Comment on a document, its selected text, or reply',
        description:
          'Add a comment to a document. A new thread on selected text needs quote, from, to ' +
          'and version; a new thread without them is about the whole document.',
        ...mcpTool('add_document_comment'),
      },
    },
  )
  .patch(
    '/documents/:documentId/comments/:commentId',
    ({ docs, params, user, body }) =>
      updateDocumentComment(
        docs.space,
        params.documentId,
        requireUser(user).id,
        params.commentId,
        body,
      ),
    {
      document: 'edit',
      params: documentCommentParams,
      body: documentCommentUpdateBody,
      response: { 200: t.Object({ ok: t.Boolean() }), ...commonErrors },
      detail: {
        summary: 'Edit a document comment or resolve a thread',
        description:
          "Change the `body` of your own comment, or set `resolved` on a thread's first comment " +
          'to resolve or reopen the thread.',
        ...mcpTool('update_document_comment'),
      },
    },
  )
  .delete(
    '/documents/:documentId/comments/:commentId',
    async ({ docs, params, user }) => {
      await deleteDocumentComment(docs, params.documentId, requireUser(user).id, params.commentId);
      return noContent();
    },
    {
      document: 'edit',
      params: documentCommentParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete a document comment',
        description:
          'Delete a comment of a document; the first comment of a thread takes its replies with ' +
          "it. Another member's comment takes the right to run the space's Docs: the project " +
          'owner, or an admin of the team or the workspace.',
        ...mcpTool('delete_document_comment'),
      },
    },
  )
  .post(
    '/documents/:documentId/comments/:commentId/reactions',
    async ({ docs, params, user, body, set }) => {
      set.status = 201;
      return addDocumentCommentReaction(
        docs.space,
        params.documentId,
        requireUser(user).id,
        params.commentId,
        body.emoji,
      );
    },
    {
      document: 'edit',
      params: documentCommentParams,
      body: addReactionBody,
      response: { 201: t.Array(CommentReactionResponse), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'React to a document comment',
        description:
          'Add an emoji reaction to a comment of a document and answer with all its reactions. ' +
          'Adding the same emoji again changes nothing. A comment takes at most 20 different emoji.',
        ...mcpTool('add_document_comment_reaction', { idempotentHint: true }),
      },
    },
  )
  .delete(
    '/documents/:documentId/comments/:commentId/reactions/:emoji',
    async ({ params, user }) => {
      await removeDocumentCommentReaction(
        params.documentId,
        requireUser(user).id,
        params.commentId,
        params.emoji,
      );
      return noContent();
    },
    {
      document: 'edit',
      params: documentCommentReactionParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Remove a reaction from a document comment',
        description:
          'Take back your own emoji reaction. Removing one that is not there changes nothing.',
        ...mcpTool('remove_document_comment_reaction', { destructiveHint: false }),
      },
    },
  );
