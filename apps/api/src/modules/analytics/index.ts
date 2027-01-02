import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { assertFeatureEnabled, requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { reachesFromProject } from '#modules/initiatives/access';
import { guards } from '#shared/guards';
import { mcpTool } from '#mcp/generate';
import { accessErrors, commonErrors } from '#shared/responses';
import {
  ActivityPage,
  AgentRunFeedListResponse,
  AgentRunStatsDto,
  AgentWorkloadListResponse,
  BreakdownListResponse,
  BurnupDto,
  ManagementDto,
  PulseListResponse,
  StatsDto,
  ThroughputListResponse,
  WebhookStatsDto,
  activityQuery,
  agentRunFeedQuery,
  breakdownQuery,
  burnupQuery,
  daysQuery,
  managementQuery,
  pulseQuery,
  throughputQuery,
} from './model';
import { activityParams, burnupParams, pulseParams, throughputWeeks, windowDays } from './params';
import {
  getStats,
  getManagement,
  getBreakdown,
  getPulse,
  getThroughput,
  getBurnup,
  listActivity,
  listAgentRunFeed,
  getAgentRunStats,
  getWebhookStats,
  getAgentWorkload,
} from './service';

// Read-only project analytics that back the dashboard widgets. Every route is
// under /projects/:projectKey/analytics and gated by the dashboards read
// permission (the analytics feed the dashboards). All figures come from existing
// tables; see service.ts. The same figures over several projects are in home.ts.

export const analyticsRoutes = new Elysia({
  name: 'analytics',
  detail: { tags: ['Analytics'] },
})
  .use(authContext)
  .use(guards)
  .get(
    '/projects/:projectKey/analytics/stats',
    async ({ project }) => {
      return getStats([project.id]);
    },
    {
      permission: ['dashboards', 'read'],
      response: { 200: StatsDto, ...accessErrors },
      detail: {
        summary: 'Get project stats',
        description: 'Get issue counts by state: open, in progress, overdue and more.',
        ...mcpTool('get_project_stats'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/management',
    async ({ project, query, user, request }) => {
      const { from, to, initiativeId } = query;
      if (from && to && from > to) throw new HttpError(400, 'from must not be after to');
      if (initiativeId != null) {
        assertFeatureEnabled(project, 'initiatives');
        if (
          !(await reachesFromProject(
            project.id,
            initiativeId,
            requireUser(user).id,
            request.headers,
          ))
        )
          throw new HttpError(404, 'Initiative not found');
      }
      return getManagement(project.id, query);
    },
    {
      query: managementQuery,
      permission: ['dashboards', 'read'],
      feature: 'dashboards',
      response: { 200: ManagementDto, ...commonErrors },
      detail: {
        summary: 'Get project progress and member contributions',
        description:
          'Count issues active in the period by current assignee and time spent in it by author. ' +
          'Exclude archived and canceled issues. Use inclusive UTC dates.',
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/breakdown',
    async ({ project, query }) => {
      return getBreakdown([project.id], query.by, query.cycleId ?? null);
    },
    {
      query: breakdownQuery,
      permission: ['dashboards', 'read'],
      response: { 200: BreakdownListResponse, ...commonErrors },
      detail: {
        summary: 'Get project breakdown',
        description: 'Get issue counts grouped by one dimension.',
        ...mcpTool('get_project_breakdown'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/pulse',
    async ({ project, query, user }) => {
      const { unit, columns } = pulseParams(query);
      const viewerId = requireUser(user).id;
      const actorUserId = query.scope === 'me' ? viewerId : undefined;
      return getPulse([project.id], viewerId, unit, columns, actorUserId);
    },
    {
      query: pulseQuery,
      permission: ['dashboards', 'read'],
      response: { 200: PulseListResponse, ...commonErrors },
      detail: {
        summary: 'Get project pulse',
        description:
          "Get activity counts over time. scope 'me' counts only " +
          "your actions. 'project' counts all project activity.",
        ...mcpTool('get_project_pulse'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/throughput',
    async ({ project, query }) => {
      return getThroughput([project.id], throughputWeeks(query));
    },
    {
      query: throughputQuery,
      permission: ['dashboards', 'read'],
      response: { 200: ThroughputListResponse, ...commonErrors },
      detail: {
        summary: 'Get project throughput',
        description: 'Get created and closed issue counts over time.',
        ...mcpTool('get_project_throughput'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/burnup',
    async ({ project, query, user, request }) => {
      const params = burnupParams(query);
      const { initiativeId } = params;
      if (
        initiativeId != null &&
        !(await reachesFromProject(project.id, initiativeId, requireUser(user).id, request.headers))
      )
        throw new HttpError(404, 'Initiative not found');
      return getBurnup([project.id], params);
    },
    {
      query: burnupQuery,
      permission: ['dashboards', 'read'],
      response: { 200: BurnupDto, ...commonErrors },
      detail: {
        summary: 'Get project burnup',
        description:
          'Get scope, started and completed issue counts at the end of each day, with a ' +
          'completion date forecast from the recent closing rate ' +
          'and scope growth. initiativeId limits it to one initiative.',
        ...mcpTool('get_project_burnup'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/activity',
    async ({ project, query, user }) =>
      listActivity([project.id], requireUser(user).id, activityParams(query)),
    {
      query: activityQuery,
      permission: ['dashboards', 'read'],
      response: { 200: ActivityPage, ...commonErrors },
      detail: {
        summary: 'Get project activity',
        description:
          "Get the project's issue activity feed, newest first: " +
          'comments and changes such as creation and state moves.',
        ...mcpTool('get_project_activity'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/agent-runs',
    async ({ project, query, user }) =>
      listAgentRunFeed([project.id], requireUser(user).id, {
        status: query.status,
        limit: query.limit,
      }),
    {
      query: agentRunFeedQuery,
      permission: ['dashboards', 'read'],
      response: { 200: AgentRunFeedListResponse, ...commonErrors },
      detail: {
        summary: 'List agent runs',
        description: "List the project's agent runs.",
        ...mcpTool('list_agent_runs'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/agent-run-stats',
    async ({ project, query, user }) =>
      getAgentRunStats([project.id], requireUser(user).id, windowDays(query)),
    {
      query: daysQuery,
      permission: ['dashboards', 'read'],
      response: { 200: AgentRunStatsDto, ...commonErrors },
      detail: {
        summary: 'Get agent run stats',
        description: 'Count agent runs by outcome: success, failed, pending.',
        ...mcpTool('get_agent_run_stats'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/webhook-stats',
    async ({ project, query }) => {
      return getWebhookStats([project.id], windowDays(query));
    },
    {
      query: daysQuery,
      permission: ['dashboards', 'read'],
      response: { 200: WebhookStatsDto, ...commonErrors },
      detail: {
        summary: 'Get webhook stats',
        description: 'Get webhook delivery outcomes and counts of active and disabled webhooks.',
        ...mcpTool('get_webhook_stats'),
      },
    },
  )

  .get(
    '/projects/:projectKey/analytics/agent-workload',
    async ({ project, user }) => getAgentWorkload([project.id], requireUser(user).id),
    {
      permission: ['dashboards', 'read'],
      response: { 200: AgentWorkloadListResponse, ...accessErrors },
      detail: {
        summary: 'Get agent workload',
        description: "Get each agent's open delegated issues and run outcomes.",
        ...mcpTool('get_agent_workload'),
      },
    },
  );
