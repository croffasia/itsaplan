import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards, requiresPermission } from '#shared/guards';
import { requireTeamPermission, requireUser } from '#shared/access';
import { noContent } from '#shared/http';
import { HttpError, rethrowDuplicate } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import { paginate } from '#shared/pagination';
import { valueList } from '#shared/schemas';
import { projectColumns, scheduleProjects } from './access';
import { nextCronRun } from './cron';
import { checkScheduleOptions, isScheduleType, scheduleTypes } from './extension';
import {
  AgentScheduleResponse,
  AgentSchedulePageResponse,
  agentSchedulePageQuery,
  ScheduleAgentOptionsResponse,
  workspaceScheduleOptionsQuery,
  ScheduleProjectOptionsResponse,
  workspaceSchedulePageQuery,
  workspaceSchedulesParams,
  CanceledRunsResponse,
  QueuedRunResponse,
  ScheduleRunListResponse,
  createScheduleBody,
  scheduleParams,
  scheduleRunParams,
  updateScheduleBody,
} from './model';
import {
  cancelPendingScheduleRuns,
  createAgentSchedule,
  deleteAgentSchedule,
  enqueueManualScheduleRun,
  getAgentSchedule,
  listAgentSchedules,
  listScheduleRuns,
  newScheduleTrigger,
  scheduleAgents,
  type AgentScheduleStatus,
  type ScheduleFilter,
  requiredText,
  scheduleTriggerFields,
  updateAgentSchedule,
} from './service';

const scheduleFilter = (query: {
  search?: string;
  type?: string;
  agentId?: string;
  status?: string;
}): ScheduleFilter => ({
  search: query.search,
  types: valueList(query.type),
  agentIds: valueList(query.agentId)?.map(Number),
  statuses: valueList(query.status) as AgentScheduleStatus[] | undefined,
});

const projectsOf = (
  user: Parameters<typeof requireUser>[0],
  workspaceId: number,
  query: { projectIds?: string },
  headers: Headers,
) =>
  scheduleProjects(
    requireUser(user).id,
    workspaceId,
    valueList(query.projectIds)?.map(Number) ?? null,
    headers,
  );

export const agentScheduleRoutes = new Elysia({
  name: 'agent-schedules',
  detail: { tags: ['Agent Schedules'] },
})
  .use(authContext)
  .use(guards)
  .get(
    '/agent-schedules/types/options',
    ({ user }) => {
      requireUser(user);
      return scheduleTypes();
    },
    {
      response: { 200: t.Array(t.String()), ...commonErrors },
      detail: {
        summary: 'List the agent schedule types',
        description:
          'The schedule types this instance runs: the values list_agent_schedules and ' +
          'list_workspace_agent_schedules take in `type`.',
        ...mcpTool('list_agent_schedule_types'),
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-schedules',
    ({ project, user, query }) =>
      paginate(query, (window) =>
        listAgentSchedules([project.id], requireUser(user).id, window, scheduleFilter(query)),
      ),
    {
      permission: ['agent_schedules', 'read'],
      query: agentSchedulePageQuery,
      response: { 200: AgentSchedulePageResponse, ...accessErrors },
      detail: {
        summary: 'List agent schedules',
        description:
          "List the project's agent schedules, one page at a time, newest first, with cron or " +
          'column, next run and last run; by text in the name or the task, type, agent and status.',
        ...mcpTool('list_agent_schedules'),
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-schedules/agents/options',
    ({ project }) => scheduleAgents([project.id]),
    {
      permission: ['agent_schedules', 'read'],
      response: { 200: ScheduleAgentOptionsResponse, ...accessErrors },
      detail: {
        summary: "List the agents of a project's agent schedules",
        description:
          "The agents of the project's schedules by name: the values list_agent_schedules takes " +
          'in `agentId`.',
        ...mcpTool('list_agent_schedule_agents'),
      },
    },
  )
  .get(
    '/workspaces/:workspaceId/agent-schedules',
    async ({ user, params, query, request }) => {
      const projects = await projectsOf(user, params.workspaceId, query, request.headers);
      const ids = projects.map((one) => one.id);
      return paginate(query, (window) =>
        listAgentSchedules(ids, requireUser(user).id, window, scheduleFilter(query)),
      );
    },
    {
      params: workspaceSchedulesParams,
      query: workspaceSchedulePageQuery,
      response: { 200: AgentSchedulePageResponse, ...commonErrors },
      detail: {
        summary: "List the agent schedules of a workspace's projects",
        description:
          "List the agent schedules of the workspace's projects whose schedules you may read, or " +
          'of those of them `projectIds` names, one page at a time, newest first; by text in the ' +
          'name or the task, type, agent and status. For one project, use list_agent_schedules.',
        ...requiresPermission(['agent_schedules', 'read']),
        ...mcpTool('list_workspace_agent_schedules'),
      },
    },
  )
  .get(
    '/workspaces/:workspaceId/agent-schedules/agents/options',
    async ({ user, params, query, request }) => {
      const projects = await projectsOf(user, params.workspaceId, query, request.headers);
      return scheduleAgents(projects.map((one) => one.id));
    },
    {
      params: workspaceSchedulesParams,
      query: workspaceScheduleOptionsQuery,
      response: { 200: ScheduleAgentOptionsResponse, ...commonErrors },
      detail: {
        summary: "List the agents of the agent schedules of a workspace's projects",
        description:
          "The agents of the schedules of the workspace's projects whose schedules you may read, " +
          'or of those of them `projectIds` names, by name: the values ' +
          'list_workspace_agent_schedules takes in `agentId`.',
        ...requiresPermission(['agent_schedules', 'read']),
        ...mcpTool('list_workspace_agent_schedule_agents'),
      },
    },
  )
  .get(
    '/workspaces/:workspaceId/agent-schedules/projects/options',
    async ({ user, params, query, request }) => {
      const projects = await projectsOf(user, params.workspaceId, query, request.headers);
      const columns = await projectColumns(projects.map((one) => one.id));
      return projects.map((one) => ({ ...one, columns: columns.get(one.id)! }));
    },
    {
      params: workspaceSchedulesParams,
      query: workspaceScheduleOptionsQuery,
      response: { 200: ScheduleProjectOptionsResponse, ...commonErrors },
      detail: {
        summary: "List the projects of a workspace's agent schedules",
        description:
          "The workspace's projects whose schedules you may read, or those of them `projectIds` " +
          'names, with their columns and what you may do to their schedules.',
        ...requiresPermission(['agent_schedules', 'read']),
        ...mcpTool('list_workspace_agent_schedule_projects'),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-schedules',
    async ({ project, body, set, user }) => {
      const type = body.type ?? 'cron';
      if (!isScheduleType(type)) throw new HttpError(400, 'Unknown schedule type');
      if (type === 'email') {
        await requireTeamPermission(project.teamId, user, 'integrations', 'read');
      }
      const trigger = await newScheduleTrigger(project, type, body);
      const options = await checkScheduleOptions({
        type,
        options: body.options ?? {},
        projectId: project.id,
      });
      let row;
      try {
        row = await createAgentSchedule({
          projectId: project.id,
          teamId: project.teamId,
          agentId: body.agentId,
          actorUserId: requireUser(user).id,
          name: requiredText(body.name, 'Name'),
          type,
          status: body.status ?? 'active',
          options,
          ...trigger,
        });
      } catch (err) {
        rethrowDuplicate(err, 'schedule');
      }
      if (!row) throw new HttpError(400, 'Select an agent from this project');
      set.status = 201;
      return row;
    },
    {
      body: createScheduleBody,
      permission: ['agent_schedules', 'create'],
      response: { 201: AgentScheduleResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create an agent schedule',
        description:
          'Create a schedule that sends a task to an agent: on a cron, on each issue that enters ' +
          'a column, when a new email arrives, or on a type this instance adds. It starts active ' +
          'unless status is set.',
        ...mcpTool('create_agent_schedule'),
      },
    },
  )
  .patch(
    '/projects/:projectKey/agent-schedules/:scheduleId',
    async ({ project, params, body, user }) => {
      const current = await getAgentSchedule(project.id, params.scheduleId, requireUser(user).id);
      if (!current) throw new HttpError(404, 'Schedule not found');
      if (!current.supported) {
        throw new HttpError(
          409,
          'This schedule was set up with Cloud or Pro and does not run here; it can only be deleted',
        );
      }
      if (
        current.type === 'email' &&
        body.credentialId !== undefined &&
        body.credentialId !== current.credentialId
      ) {
        await requireTeamPermission(project.teamId, user, 'integrations', 'read');
      }
      const trigger = await scheduleTriggerFields(project, current.type, body);
      // A resumed cron schedule runs next from now, not from when it was paused.
      const resuming = body.status === 'active' && current.status === 'paused';
      if (resuming && trigger.nextRunAt === undefined && current.cron !== null) {
        trigger.nextRunAt = nextCronRun(current.cron);
      }
      const options =
        body.options === undefined
          ? undefined
          : await checkScheduleOptions({
              type: current.type,
              options: body.options,
              projectId: project.id,
            });
      let row;
      try {
        row = await updateAgentSchedule(
          project.id,
          params.scheduleId,
          {
            ...(body.agentId !== undefined ? { agentId: body.agentId } : {}),
            ...(body.name !== undefined ? { name: requiredText(body.name, 'Name') } : {}),
            ...trigger,
            ...(options !== undefined ? { options } : {}),
            ...(body.status !== undefined ? { status: body.status } : {}),
          },
          requireUser(user).id,
          project.teamId,
        );
      } catch (err) {
        rethrowDuplicate(err, 'schedule');
      }
      if (!row) throw new HttpError(404, 'Schedule not found');
      return row;
    },
    {
      params: scheduleParams,
      body: updateScheduleBody,
      permission: ['agent_schedules', 'edit'],
      response: { 200: AgentScheduleResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update an agent schedule',
        description:
          "Update a schedule's agent, task, cron, column, options or status. Its type cannot " +
          'change. A schedule this instance does not support returns 409.',
        ...mcpTool('update_agent_schedule'),
      },
    },
  )
  .delete(
    '/projects/:projectKey/agent-schedules/:scheduleId',
    async ({ project, params, user }) => {
      if (!(await deleteAgentSchedule(project.id, params.scheduleId, requireUser(user).id))) {
        throw new HttpError(404, 'Schedule not found');
      }
      return noContent();
    },
    {
      params: scheduleParams,
      permission: ['agent_schedules', 'delete'],
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete an agent schedule',
        description: 'Permanently delete a schedule and its run history.',
        ...mcpTool('delete_agent_schedule'),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-schedules/:scheduleId/run',
    async ({ project, params, set, user }) => {
      const runId = await enqueueManualScheduleRun(
        project.id,
        params.scheduleId,
        requireUser(user).id,
      );
      if (runId == null) throw new HttpError(404, 'Schedule not found');
      set.status = 202;
      return { runId };
    },
    {
      params: scheduleParams,
      permission: ['agent_schedules', 'edit'],
      response: { 202: QueuedRunResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Run an agent schedule now',
        description:
          'Queue a run of the schedule now and return its run id. Read the result with ' +
          "list_agent_schedule_runs. Only a 'cron' schedule can run on demand. Other runs work " +
          'on the issue that started them. A schedule whose agent was detached from the project ' +
          'returns 409.',
        ...mcpTool('run_agent_schedule'),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-schedules/:scheduleId/runs/cancel',
    async ({ project, params, user }) => {
      const canceled = await cancelPendingScheduleRuns(
        project.id,
        params.scheduleId,
        requireUser(user).id,
      );
      if (canceled == null) throw new HttpError(404, 'Schedule not found');
      return { canceled };
    },
    {
      params: scheduleParams,
      permission: ['agent_schedules', 'edit'],
      response: { 200: CanceledRunsResponse, ...commonErrors },
      detail: {
        summary: 'End the pending runs of an agent schedule',
        description:
          'Cancel all runs of the schedule that have not ' +
          'started. Runs in progress and finished runs do not change.',
        ...mcpTool('cancel_agent_schedule_runs', { additive: false }),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-schedules/:scheduleId/runs/:runId/cancel',
    async ({ project, params, user }) => {
      const canceled = await cancelPendingScheduleRuns(
        project.id,
        params.scheduleId,
        requireUser(user).id,
        params.runId,
      );
      if (canceled == null) throw new HttpError(404, 'Schedule not found');
      if (canceled === 0) throw new HttpError(404, 'Pending run not found');
      return { canceled };
    },
    {
      params: scheduleRunParams,
      permission: ['agent_schedules', 'edit'],
      response: { 200: CanceledRunsResponse, ...commonErrors },
      detail: {
        summary: 'End one pending run of an agent schedule',
        description: 'Cancel a run that has not started.',
        ...mcpTool('cancel_agent_schedule_run', { additive: false }),
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-schedules/:scheduleId/runs',
    async ({ project, params, user }) => {
      const rows = await listScheduleRuns(project.id, params.scheduleId, requireUser(user).id);
      if (!rows) throw new HttpError(404, 'Schedule not found');
      return rows;
    },
    {
      params: scheduleParams,
      permission: ['agent_schedules', 'read'],
      response: { 200: ScheduleRunListResponse, ...commonErrors },
      detail: {
        summary: 'List agent schedule runs',
        description:
          "List the schedule's last 50 runs, newest first, with status, output and error.",
        ...mcpTool('list_agent_schedule_runs'),
      },
    },
  );
