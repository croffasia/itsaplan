import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import {
  FiledJoinRequestListResponse,
  JoinRequestResponse,
  JoinableWorkspaceListResponse,
  acceptJoinRequestBody,
  createJoinRequestsBody,
  joinRequestParams,
  joinableWorkspacesQuery,
} from './model';
import {
  acceptJoinRequest,
  createJoinRequests,
  declineJoinRequest,
  getJoinRequest,
  listJoinableWorkspaces,
  mayAnswerJoinRequest,
  reopenJoinRequest,
  type Requester,
} from './service';

function requester(
  user: { id: string; email?: string | null; emailVerified?: boolean } | null,
): Requester {
  const current = requireUser(user);
  return {
    id: current.id,
    email: current.email ?? '',
    emailVerified: user?.emailVerified === true,
  };
}

export const joinRequestRoutes = new Elysia({
  name: 'join-requests',
  detail: { tags: ['Join requests'] },
})
  .use(authContext)
  .macro({
    // One who answers the requests to the workspace a request is to.
    joinRequestResponder: {
      async resolve({ params, user }) {
        const current = requireUser(user);
        const id = Number((params as { joinRequestId: string }).joinRequestId);
        if (!(await mayAnswerJoinRequest(id, current.id))) {
          throw new HttpError(404, 'Request not found');
        }
        return { responderId: current.id };
      },
    },
  })

  .get(
    '/join-requests/workspaces',
    ({ user, query }) => listJoinableWorkspaces(requester(user), query.search),
    {
      query: joinableWorkspacesQuery,
      response: { 200: JoinableWorkspaceListResponse, ...errors(400, 401, 403) },
      detail: {
        summary: 'List workspaces you may ask to join',
        description:
          'Without a search: the workspaces you asked to join, then the three with the most ' +
          'people. A search matches the name and returns up to ten.',
      },
    },
  )

  .post(
    '/join-requests',
    ({ user, body }) => createJoinRequests(requester(user), body.workspaceIds),
    {
      body: createJoinRequestsBody,
      response: { 200: FiledJoinRequestListResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Ask to join workspaces',
        description:
          'Ask to join each workspace. Those who answer its requests get it in the inbox and by ' +
          'email. A workspace you already asked stays as it is. Returns the requests filed, ' +
          'without the workspaces asked before.',
      },
    },
  )

  .get('/join-requests/:joinRequestId', ({ params }) => getJoinRequest(params.joinRequestId), {
    params: joinRequestParams,
    joinRequestResponder: true,
    response: { 200: JoinRequestResponse, ...accessErrors },
    detail: { summary: 'Get a request to join your workspace' },
  })

  .post(
    '/join-requests/:joinRequestId/accept',
    ({ params, body, responderId }) => acceptJoinRequest(params.joinRequestId, responderId, body),
    {
      params: joinRequestParams,
      body: acceptJoinRequestBody,
      joinRequestResponder: true,
      response: { 200: JoinRequestResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Accept a request to join your workspace',
        description:
          "Puts the person into the project on the role, and into the project's team as a member. " +
          'An email tells them.',
      },
    },
  )

  .post(
    '/join-requests/:joinRequestId/decline',
    ({ params, responderId }) => declineJoinRequest(params.joinRequestId, responderId),
    {
      params: joinRequestParams,
      joinRequestResponder: true,
      response: { 200: JoinRequestResponse, ...accessErrors, ...errors(409) },
      detail: { summary: 'Decline a request to join your workspace' },
    },
  )

  .post(
    '/join-requests/:joinRequestId/reopen',
    ({ params }) => reopenJoinRequest(params.joinRequestId),
    {
      params: joinRequestParams,
      joinRequestResponder: true,
      response: { 200: JoinRequestResponse, ...accessErrors, ...errors(409) },
      detail: { summary: 'Take back the decline of a request to join your workspace' },
    },
  );
