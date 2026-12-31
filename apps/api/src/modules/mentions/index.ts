import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { requireUser } from '#shared/access';
import { commonErrors } from '#shared/responses';
import {
  MentionCandidateResponse,
  documentMentionParams,
  issueMentionCandidatesQuery,
  issueMentionParams,
  mentionCandidatesQuery,
} from './model';
import { listInitiativeMentionCandidates, listMentionCandidates } from './service';
import { documentGuards } from '#modules/documents/guards';
import { getInitiativeOwner, initiativeGuard } from '#modules/initiatives/access';
import { initiativeParams } from '#modules/initiatives/model';

export const mentionRoutes = new Elysia({ name: 'mentions', detail: { tags: ['Mentions'] } })
  .use(authContext)
  .use(guards)
  .get(
    '/projects/:projectKey/mention-candidates',
    ({ project, user, query }) =>
      listMentionCandidates(project.id, requireUser(user).id, { on: 'issue', ...query }),
    {
      permission: ['work_items', 'read'],
      params: issueMentionParams,
      query: issueMentionCandidatesQuery,
      response: { 200: t.Array(MentionCandidateResponse), ...commonErrors },
      detail: {
        summary: 'List who a mention on an issue reaches',
        description:
          'The members and agents an @username in a comment or in the text of an issue would reach, the caller left out.',
      },
    },
  )
  .use(documentGuards)
  .get(
    '/documents/:documentId/mention-candidates',
    ({ docs, user, params, query }) =>
      listMentionCandidates(docs.space.projectId, requireUser(user).id, {
        on: 'document',
        documentId: params.documentId,
        place: query.place,
      }),
    {
      document: 'read',
      params: documentMentionParams,
      query: mentionCandidatesQuery,
      response: { 200: t.Array(MentionCandidateResponse), ...commonErrors },
      detail: {
        summary: 'List who a mention in a document reaches',
        description:
          'The people and agents an @username in a comment on a document or in its text would reach, the caller left out.',
      },
    },
  )
  .macro({
    initiative: initiativeGuard('Initiative not found', (p) =>
      getInitiativeOwner(Number(p.initiativeId)),
    ),
  })
  .get(
    '/initiatives/:initiativeId/mention-candidates',
    ({ initiativeOwner, user }) =>
      listInitiativeMentionCandidates(initiativeOwner, requireUser(user).id),
    {
      initiative: 'read',
      params: initiativeParams,
      response: { 200: t.Array(MentionCandidateResponse), ...commonErrors },
      detail: {
        summary: 'List who a mention on an initiative reaches',
        description:
          'The people and agents an @username in a comment on an initiative would reach, the caller left out.',
      },
    },
  );
