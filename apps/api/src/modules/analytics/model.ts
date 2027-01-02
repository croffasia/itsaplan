import { t } from 'elysia';
import { ActivityPayloadResponse } from '#shared/activity';
import { agentRunTrigger } from '#modules/agents/model';
import { ActorSourceResponse } from '#modules/git/model';
import { idListQuery, instantQuery, isoDate } from '#shared/schemas';

export const StatsDto = t.Object({
  open: t.Number(),
  inProgress: t.Number(),
  backlog: t.Number(),
  overdue: t.Number(),
  unassigned: t.Number(),
  closedLast7d: t.Number(),
});

export const managementQuery = t.Object({
  from: t.Optional(isoDate('First day, inclusive (UTC).')),
  to: t.Optional(isoDate('Last day, inclusive (UTC).')),
  initiativeId: t.Optional(t.Integer({ minimum: 1, maximum: 2_147_483_647 })),
});

export const ManagementDto = t.Object({
  people: t.Array(
    t.Object({
      userId: t.Nullable(t.String()),
      name: t.Nullable(t.String()),
      assigned: t.Number(),
      completed: t.Number(),
      overdue: t.Number(),
      blocked: t.Number(),
      withDueDate: t.Number(),
      onTime: t.Number(),
      estimateMinutes: t.Number(),
      completedMinutes: t.Number(),
      points: t.Number(),
      completedPoints: t.Number(),
      loggedMinutes: t.Number(),
    }),
  ),
});

const BreakdownItem = t.Object({
  key: t.String(),
  label: t.String(),
  count: t.Number(),
  color: t.Nullable(t.String()),
});

const PulseBucket = t.Object({
  label: t.String(),
  count: t.Number(),
});

const ThroughputWeek = t.Object({
  week: t.String(),
  created: t.Number(),
  closed: t.Number(),
});

const BurnupDay = t.Object({
  date: t.String(),
  scope: t.Number(),
  started: t.Number(),
  completed: t.Number(),
});

export const BurnupDto = t.Object({
  days: t.Array(BurnupDay),
  forecast: t.Object({
    windowDays: t.Number(),
    velocityPerDay: t.Number(),
    scopeGrowthPerDay: t.Number(),
    remaining: t.Number(),
    projectedScope: t.Number(),
    projectedDate: t.Nullable(t.String()),
    optimisticDate: t.Nullable(t.String()),
    pessimisticDate: t.Nullable(t.String()),
  }),
  targetDate: t.Nullable(t.String()),
});

const ActivityItem = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  issueId: t.Number(),
  issueSequence: t.Number(),
  issueTitle: t.String(),
  kind: t.String(),
  actorUserId: t.Nullable(t.String()),
  actorName: t.Nullable(t.String()),
  actorSource: ActorSourceResponse,
  body: t.Nullable(t.String()),
  action: t.Nullable(t.String()),
  payload: ActivityPayloadResponse,
  internal: t.Boolean(),
  createdAt: t.String(),
});

const ActivityCursorDto = t.Object({
  ts: t.String(),
  id: t.Number(),
});

export const ActivityPage = t.Object({
  items: t.Array(ActivityItem),
  nextCursor: t.Nullable(ActivityCursorDto),
});

const AgentRunFeedItem = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  status: t.String(),
  trigger: agentRunTrigger,
  agentId: t.Number(),
  agentName: t.String(),
  issueId: t.Nullable(t.Number()),
  issueSequence: t.Nullable(t.Number()),
  lastError: t.Nullable(t.String()),
  createdAt: t.String(),
});

export const AgentRunStatsDto = t.Object({
  total: t.Number(),
  success: t.Number(),
  failed: t.Number(),
  pending: t.Number(),
});

export const WebhookStatsDto = t.Object({
  total: t.Number(),
  success: t.Number(),
  failed: t.Number(),
  pending: t.Number(),
  activeWebhooks: t.Number(),
  disabledWebhooks: t.Number(),
});

const AgentWorkloadItem = t.Object({
  agentId: t.Number(),
  agentName: t.String(),
  kind: t.String(),
  delegatedOpen: t.Number(),
  runsTotal: t.Number(),
  runsSuccess: t.Number(),
  runsFailed: t.Number(),
});

export const BreakdownListResponse = t.Array(BreakdownItem);

export const PulseListResponse = t.Array(PulseBucket);

export const ThroughputListResponse = t.Array(ThroughputWeek);

export const AgentRunFeedListResponse = t.Array(AgentRunFeedItem);

export const AgentWorkloadListResponse = t.Array(AgentWorkloadItem);

export const breakdownQuery = t.Object({
  by: t.Union([
    t.Literal('status'),
    t.Literal('priority'),
    t.Literal('type'),
    t.Literal('assignee'),
    t.Literal('delegate'),
  ]),
  cycleId: t.Optional(
    t.Integer({ description: 'Cycle id from list_cycles. Counts only the issues in that cycle.' }),
  ),
});

export const pulseQuery = t.Object({
  scope: t.Optional(t.Union([t.Literal('project'), t.Literal('me')])),
  unit: t.Optional(t.Union([t.Literal('hour'), t.Literal('day'), t.Literal('week')])),
  columns: t.Optional(t.Numeric()),
});

export const throughputQuery = t.Object({ weeks: t.Optional(t.Numeric()) });

export const burnupQuery = t.Object({
  days: t.Optional(t.Numeric()),
  initiativeId: t.Optional(t.Numeric()),
  forecastWeeks: t.Optional(t.Numeric()),
});

export const activityQuery = t.Object({
  limit: t.Optional(t.Numeric({ description: '1-100. Default 25.' })),
  cursor: t.Optional(
    t.String({ description: 'nextCursor from the previous page, as a JSON string.' }),
  ),
  actorUserId: t.Optional(t.String()),
  action: t.Optional(
    t.String({ description: "Change-log action, such as 'created' or 'status'." }),
  ),
  from: instantQuery('At or after this'),
  to: instantQuery('Before this'),
  // Comma-separated issue ids the client resolved from the widget's work items
  // filter; absent means no issue-scope restriction.
  issueIds: t.Optional(t.String()),
});

export const agentRunFeedQuery = t.Object({
  status: t.Optional(t.Union([t.Literal('pending'), t.Literal('success'), t.Literal('failed')])),
  limit: t.Optional(t.Numeric()),
});

export const daysQuery = t.Object({ days: t.Optional(t.Numeric()) });

// The same queries for the metrics counted over several projects, which name the projects.
const countedProjects = {
  projectIds: idListQuery('Comma-separated ids of the projects to count.'),
};
export const homeBreakdownQuery = t.Object({
  by: breakdownQuery.properties.by,
  ...countedProjects,
});
export const homePulseQuery = t.Object({ ...pulseQuery.properties, ...countedProjects });
export const homeThroughputQuery = t.Object({ ...throughputQuery.properties, ...countedProjects });
export const homeBurnupQuery = t.Object({ ...burnupQuery.properties, ...countedProjects });
export const homeActivityQuery = t.Object({ ...activityQuery.properties, ...countedProjects });
export const homeAgentRunFeedQuery = t.Object({
  ...agentRunFeedQuery.properties,
  ...countedProjects,
});
export const homeDaysQuery = t.Object({ ...daysQuery.properties, ...countedProjects });
export const homeAgentWorkloadQuery = t.Object(countedProjects);
