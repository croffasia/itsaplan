import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { teamParams } from '#modules/teams/model';
import { createHttpToolBody, HttpToolResponse, httpToolParams, updateHttpToolBody } from './model';
import { createHttpTool, getHttpTool, updateHttpTool } from './service';

function assertEdition(): void {
  if (!editionOn()) throw new HttpError(404, 'Not found');
}

// A team's HTTP tools. Each is listed, enabled on agents and deleted as a configured tool
// (the agent-tools routes); these routes create one and read or change its request.
export const httpToolRoutes = new Elysia({ name: 'http-tools', detail: { tags: ['HTTP Tools'] } })
  .use(authContext)
  .use(guards)

  .post(
    '/teams/:teamId/http-tools',
    async ({ membership, body, set }) => {
      assertEdition();
      set.status = 201;
      return createHttpTool(membership.teamId, body);
    },
    {
      params: teamParams,
      body: createHttpToolBody,
      teamPermission: ['agent_tools', 'create'],
      response: { 201: HttpToolResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create an HTTP tool',
        description:
          'Define a tool as one request to an HTTP service credential of the team. It is listed ' +
          'with the configured tools, and enabled on an agent like them.',
      },
    },
  )

  .get(
    '/teams/:teamId/http-tools/:agentToolId',
    async ({ membership, params }) => {
      assertEdition();
      const tool = await getHttpTool(membership.teamId, params.agentToolId);
      if (!tool) throw new HttpError(404, 'HTTP tool not found');
      return tool;
    },
    {
      params: httpToolParams,
      teamPermission: ['agent_tools', 'read'],
      response: { 200: HttpToolResponse, ...accessErrors },
      detail: { summary: 'Get an HTTP tool', description: 'The request an HTTP tool sends.' },
    },
  )

  .patch(
    '/teams/:teamId/http-tools/:agentToolId',
    async ({ membership, params, body }) => {
      assertEdition();
      const tool = await updateHttpTool(membership.teamId, params.agentToolId, body);
      if (!tool) throw new HttpError(404, 'HTTP tool not found');
      return tool;
    },
    {
      params: httpToolParams,
      body: updateHttpToolBody,
      teamPermission: ['agent_tools', 'edit'],
      response: { 200: HttpToolResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update an HTTP tool',
        description: 'Change the request an HTTP tool sends.',
      },
    },
  );
