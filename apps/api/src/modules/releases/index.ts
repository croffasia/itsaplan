import { Elysia } from 'elysia';
import { guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { commonErrors, errors } from '#shared/responses';
import {
  ReleaseDetail,
  ReleaseIssues,
  ReleaseList,
  ReleaseSummary,
  candidateQuery,
  changeReleaseBody,
  createReleaseBody,
  releaseParams,
  teamParams,
} from './model';
import {
  changeRelease,
  createRelease,
  getRelease,
  listReleases,
  searchCandidates,
} from './service';

function teamRequest(request: Request) {
  return boundProjectIds(request.headers) == null && !isMcpRequest(request.headers);
}

function assertTeamWrite(request: Request) {
  if (!teamRequest(request)) {
    throw new HttpError(403, 'Release changes require team access');
  }
}

export const releaseRoutes = new Elysia({ name: 'releases', detail: { tags: ['Releases'] } })
  .use(guards)
  .get(
    '/teams/:teamId/releases',
    ({ membership, request }) => listReleases(membership, teamRequest(request)),
    {
      teamMember: true,
      params: teamParams,
      response: { 200: ReleaseList, ...commonErrors },
      detail: { summary: 'List the releases of a team' },
    },
  )
  .post(
    '/teams/:teamId/releases',
    async ({ membership, request, body, set }) => {
      assertTeamWrite(request);
      const result = await createRelease(membership.teamId, body);
      set.status = 201;
      return result;
    },
    {
      teamManager: true,
      params: teamParams,
      body: createReleaseBody,
      response: { 201: ReleaseSummary, ...commonErrors },
      detail: { summary: 'Plan a release, optionally copying a checklist' },
    },
  )
  .get(
    '/teams/:teamId/releases/candidates',
    ({ membership, query, request }) => searchCandidates(membership, request.headers, query.q),
    {
      teamManager: true,
      params: teamParams,
      query: candidateQuery,
      response: { 200: ReleaseIssues, ...commonErrors },
      detail: { summary: 'Find up to 50 issues by title or identifier for a release' },
    },
  )
  .get(
    '/teams/:teamId/releases/:releaseId',
    ({ membership, params, request }) => getRelease(membership, params.releaseId, request.headers),
    {
      teamMember: true,
      params: releaseParams,
      response: { 200: ReleaseDetail, ...commonErrors },
      detail: { summary: 'Read a release, its checklist and the issues you can see' },
    },
  )
  .patch(
    '/teams/:teamId/releases/:releaseId',
    ({ membership, params, request, body }) => {
      assertTeamWrite(request);
      return changeRelease(membership, params.releaseId, body);
    },
    {
      teamManager: true,
      params: releaseParams,
      body: changeReleaseBody,
      response: { 200: ReleaseSummary, ...commonErrors, ...errors(409) },
      detail: { summary: 'Change a release, its stage, scope or checklist' },
    },
  );
