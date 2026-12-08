import { Elysia } from 'elysia';
import { projectsWithPermission } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { commonErrors } from '#shared/responses';
import { analyticsQuery, workspaceAnalyticsQuery } from '#modules/agents/core/model';
import {
  onlyProjects,
  queryProjectIds,
  workspaceScope,
} from '#modules/agents/core/runtime/analytics';
import { teamParams } from '#modules/teams/model';
import { workspaceParams } from '#modules/workspaces/model';
import { AgentAnalyticsExtrasResponse } from './model';
import { getAgentAnalyticsExtras } from './service';

const DEFAULT_DAYS = 30;

function assertEdition(): void {
  if (!editionOn()) throw new HttpError(404, 'Not found');
}

// The edition's panels of the agent dashboard, over the scope and window the core's routes
// read and with the same access.
export const agentAnalyticsExtrasRoutes = new Elysia({
  name: 'agent-analytics-extras',
  detail: { tags: ['AI Agents'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/teams/:teamId/agent-analytics/extras',
    async ({ membership, query }) => {
      assertEdition();
      const scope = {
        teamIds: [membership.teamId],
        projectIds: await projectsWithPermission(membership, 'agent_usage', 'read'),
      };
      return getAgentAnalyticsExtras(
        onlyProjects(scope, queryProjectIds(query.projectIds)),
        query.days ?? DEFAULT_DAYS,
      );
    },
    {
      params: teamParams,
      query: analyticsQuery,
      teamPermission: ['agent_usage', 'read'],
      response: { 200: AgentAnalyticsExtrasResponse, ...commonErrors },
      detail: {
        summary: 'Read more of the agent dashboard of a team',
        description:
          'Spend by person, trigger and schedule, tool calls and run time over the last `days` ' +
          'days, for the projects the team dashboard reads.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/agent-analytics/extras',
    async ({ standing, query }) => {
      assertEdition();
      return getAgentAnalyticsExtras(
        await workspaceScope(standing.workspaceId),
        query.days ?? DEFAULT_DAYS,
      );
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      query: workspaceAnalyticsQuery,
      response: { 200: AgentAnalyticsExtrasResponse, ...commonErrors },
      detail: {
        summary: 'Read more of the agent dashboard of a workspace',
        description:
          'Spend by person, trigger and schedule, tool calls and run time over every team of a ' +
          'workspace you manage.',
      },
    },
  );
