import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { noContent } from '#shared/http';
import { accessErrors, commonErrors } from '#shared/responses';
import { seesWorkspace } from '#modules/workspaces/service';
import {
  DiscussionMessagePageResponse,
  DiscussionPageResponse,
  DiscussionResponse,
  DiscussionUnreadResponse,
  discussionMessagesQuery,
  discussionParams,
  followDiscussionBody,
  listDiscussionsQuery,
  readDiscussionBody,
  workspaceDiscussionsParams,
} from './model';
import {
  countUnreadDiscussions,
  getDiscussion,
  getDiscussionMessages,
  listDiscussions,
  markDiscussionRead,
  resolveDiscussion,
  setFollowing,
  type DiscussionKind,
} from './service';

async function assertSeesWorkspace(workspaceId: number, userId: string): Promise<void> {
  if (!(await seesWorkspace(workspaceId, userId))) throw new HttpError(404, 'Workspace not found');
}

// The Discussions place of Home: the comments of the issues, Docs pages and initiatives a person
// follows, read as chats. Writing goes through each object's own comment routes. Web-only.
export const discussionRoutes = new Elysia({
  name: 'discussions',
  detail: { tags: ['Discussions'] },
})
  .use(authContext)
  .macro({
    // The issue, page or initiative of :kind/:id, read as reading the object itself is checked.
    discussion(_enabled: boolean) {
      return {
        async resolve({ params, user, request }) {
          const { kind, id } = params as { kind: DiscussionKind; id: string };
          return { target: await resolveDiscussion(kind, Number(id), user, request) };
        },
      };
    },
  })

  .get(
    '/workspaces/:workspaceId/discussions',
    async ({ params, query, user }) => {
      const userId = requireUser(user).id;
      await assertSeesWorkspace(params.workspaceId, userId);
      return listDiscussions(params.workspaceId, userId, query);
    },
    {
      params: workspaceDiscussionsParams,
      query: listDiscussionsQuery,
      response: { 200: DiscussionPageResponse, ...commonErrors },
      detail: {
        summary: 'List your discussions',
        description:
          'The issues, Docs pages and initiatives of the workspace you follow that have comments: ' +
          'those with something unread first, then the latest comment first.',
      },
    },
  )

  // The badge count. Refetched when the inbox scope of GET /sync/rev moves.
  .get(
    '/workspaces/:workspaceId/discussions/unread',
    async ({ params, user }) => {
      const userId = requireUser(user).id;
      await assertSeesWorkspace(params.workspaceId, userId);
      return { unread: await countUnreadDiscussions(params.workspaceId, userId) };
    },
    {
      params: workspaceDiscussionsParams,
      response: { 200: DiscussionUnreadResponse, ...accessErrors },
      detail: {
        summary: 'Count your unread discussions',
        description:
          'How many of the discussions you follow in the workspace have unread comments.',
      },
    },
  )

  .get(
    '/discussions/:kind/:id',
    ({ target, user, request }) => getDiscussion(target, requireUser(user).id, request.headers),
    {
      discussion: true,
      params: discussionParams,
      response: { 200: DiscussionResponse, ...commonErrors },
      detail: {
        summary: 'Get a discussion',
        description:
          'The issue, Docs page or initiative a discussion is about, with its state, the people ' +
          'who follow it and whether you may write in it.',
      },
    },
  )

  .get(
    '/discussions/:kind/:id/messages',
    ({ target, user, request, query }) =>
      getDiscussionMessages(target, requireUser(user).id, request.headers, query),
    {
      discussion: true,
      params: discussionParams,
      query: discussionMessagesQuery,
      response: { 200: DiscussionMessagePageResponse, ...commonErrors },
      detail: {
        summary: 'List the messages of a discussion',
        description:
          'The comments of the object and its main events, newest first. An initiative also ' +
          'shows the comments of its issues.',
      },
    },
  )

  .post(
    '/discussions/:kind/:id/read',
    async ({ target, user, body }) => {
      await markDiscussionRead(target, requireUser(user).id, body?.through);
      return noContent();
    },
    {
      discussion: true,
      params: discussionParams,
      body: readDiscussionBody,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Mark a discussion read',
        description:
          'Pass readThrough from the newest message page as through to leave later notifications unread. Omit it to read all comments and mentions in the discussion.',
      },
    },
  )

  .put(
    '/discussions/:kind/:id/following',
    async ({ target, user, body }) => {
      await setFollowing(target, requireUser(user).id, body.following);
      return noContent();
    },
    {
      discussion: true,
      params: discussionParams,
      body: followDiscussionBody,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Follow or leave a discussion',
        description:
          'Following is watching the object. Leaving a discussion takes it off your list and ' +
          'marks it read.',
      },
    },
  );
