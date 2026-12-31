import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { readableProjectIds, requireUser, type AuthUser } from '#shared/access';
import { requiresPermission } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { commonErrors } from '#shared/responses';
import { idList } from '#shared/schemas';
import { reachesFromProject } from '#modules/initiatives/access';
import {
  ActivityPage,
  AgentRunFeedListResponse,
  AgentRunStatsDto,
  AgentWorkloadListResponse,
  BreakdownListResponse,
  BurnupDto,
  PulseListResponse,
  ThroughputListResponse,
  WebhookStatsDto,
  homeActivityQuery,
  homeAgentRunFeedQuery,
  homeAgentWorkloadQuery,
  homeBreakdownQuery,
  homeBurnupQuery,
  homeDaysQuery,
  homePulseQuery,
  homeThroughputQuery,
} from './model';
import { activityParams, burnupParams, pulseParams, throughputWeeks, windowDays } from './params';
import {
  getAgentRunStats,
  getAgentWorkload,
  getBreakdown,
  getBurnup,
  getPulse,
  getThroughput,
  getWebhookStats,
  listActivity,
  listAgentRunFeed,
} from './service';

// The metrics of index.ts counted over several projects together, for the dashboards under
// Home. A project whose dashboards the caller may not read is left out, so two people see
// their own numbers on one shared dashboard. Web-only.

const reading = requiresPermission(['dashboards', 'read']);

async function counted(query: { projectIds?: string }, user: AuthUser | null | undefined) {
  return readableProjectIds(requireUser(user).id, [['dashboards', 'read']], {
    projectIds: idList(query.projectIds) ?? [],
  });
}

async function reachesInitiative(projectIds: number[], initiativeId: number, userId: string) {
  for (const projectId of projectIds) {
    if (await reachesFromProject(projectId, initiativeId, userId)) return true;
  }
  return false;
}

export const homeAnalyticsRoutes = new Elysia({
  name: 'home-analytics',
  detail: { tags: ['Analytics'] },
})
  .use(authContext)
  .get(
    '/analytics/breakdown',
    async ({ query, user }) => getBreakdown(await counted(query, user), query.by, null),
    {
      query: homeBreakdownQuery,
      response: { 200: BreakdownListResponse, ...commonErrors },
      detail: {
        summary: 'Get the breakdown of several projects',
        description:
          'Columns of one name and state type, and issue types of one name, are counted as one.',
        ...reading,
      },
    },
  )

  .get(
    '/analytics/pulse',
    async ({ query, user }) => {
      const { unit, columns } = pulseParams(query);
      const viewerId = requireUser(user).id;
      const actorUserId = query.scope === 'me' ? viewerId : undefined;
      return getPulse(await counted(query, user), viewerId, unit, columns, actorUserId);
    },
    {
      query: homePulseQuery,
      response: { 200: PulseListResponse, ...commonErrors },
      detail: { summary: 'Get the pulse of several projects', ...reading },
    },
  )

  .get(
    '/analytics/throughput',
    async ({ query, user }) => getThroughput(await counted(query, user), throughputWeeks(query)),
    {
      query: homeThroughputQuery,
      response: { 200: ThroughputListResponse, ...commonErrors },
      detail: { summary: 'Get the throughput of several projects', ...reading },
    },
  )

  .get(
    '/analytics/burnup',
    async ({ query, user }) => {
      const projectIds = await counted(query, user);
      const params = burnupParams(query);
      if (
        params.initiativeId != null &&
        !(await reachesInitiative(projectIds, params.initiativeId, requireUser(user).id))
      ) {
        throw new HttpError(404, 'Initiative not found');
      }
      return getBurnup(projectIds, params);
    },
    {
      query: homeBurnupQuery,
      response: { 200: BurnupDto, ...commonErrors },
      detail: { summary: 'Get the burnup of several projects', ...reading },
    },
  )

  .get(
    '/analytics/activity',
    async ({ query, user }) =>
      listActivity(await counted(query, user), requireUser(user).id, activityParams(query)),
    {
      query: homeActivityQuery,
      response: { 200: ActivityPage, ...commonErrors },
      detail: { summary: 'Get the activity of several projects', ...reading },
    },
  )

  .get(
    '/analytics/agent-runs',
    async ({ query, user }) =>
      listAgentRunFeed(await counted(query, user), requireUser(user).id, {
        status: query.status,
        limit: query.limit,
      }),
    {
      query: homeAgentRunFeedQuery,
      response: { 200: AgentRunFeedListResponse, ...commonErrors },
      detail: {
        summary: 'List the agent runs of several projects',
        description:
          'The newest agent runs of the projects, newest first: 20 by default, `limit` up to 50. ' +
          'There is no next page.',
        ...reading,
      },
    },
  )

  .get(
    '/analytics/agent-run-stats',
    async ({ query, user }) =>
      getAgentRunStats(await counted(query, user), requireUser(user).id, windowDays(query)),
    {
      query: homeDaysQuery,
      response: { 200: AgentRunStatsDto, ...commonErrors },
      detail: { summary: 'Get the agent run stats of several projects', ...reading },
    },
  )

  .get(
    '/analytics/webhook-stats',
    async ({ query, user }) => getWebhookStats(await counted(query, user), windowDays(query)),
    {
      query: homeDaysQuery,
      response: { 200: WebhookStatsDto, ...commonErrors },
      detail: { summary: 'Get the webhook stats of several projects', ...reading },
    },
  )

  .get(
    '/analytics/agent-workload',
    async ({ query, user }) => getAgentWorkload(await counted(query, user), requireUser(user).id),
    {
      query: homeAgentWorkloadQuery,
      response: { 200: AgentWorkloadListResponse, ...commonErrors },
      detail: { summary: 'Get the agent workload of several projects', ...reading },
    },
  );
