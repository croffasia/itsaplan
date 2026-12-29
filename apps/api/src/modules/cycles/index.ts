import { Elysia, t } from 'elysia';
import { mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { guards, requiresPermission } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { assertPermission, requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { DEFAULT_PAGE_SIZE, paginate } from '#shared/pagination';
import { transferCycleIssues } from '#modules/issues/service';
import { teamParams } from '#modules/teams/model';
import { seesWorkspace } from '#modules/workspaces/service';
import {
  assertProjectCycles,
  assertRunsTeamCycles,
  assertTeamCycles,
  cycleGuard,
  cycleReach,
  projectCounted,
  projectReach,
  cyclePermissions,
} from './access';
import {
  ActiveCycleListResponse,
  ActiveLoadResponse,
  CrossProjectCycleListResponse,
  HomeCycleListResponse,
  CycleListResponse,
  CycleModeResponse,
  CycleModeSwitchResponse,
  CycleOptionListResponse,
  CyclePageResponse,
  CyclePermissionsResponse,
  CycleCapacityResponse,
  CycleGroupListResponse,
  CycleReportResponse,
  CycleResponse,
  CycleVelocityResponse,
  HomeVelocityResponse,
  OwnedCycleGroupListResponse,
  OwnedCyclePageResponse,
  StartNextCycleResponse,
  TransferCycleResponse,
  completedCyclesQuery,
  completedHomeCyclesQuery,
  createCycleBody,
  cycleGroupsQuery,
  cycleModeBody,
  cycleParams,
  listCyclesQuery,
  homeActiveCyclesQuery,
  homeCycleGroupsQuery,
  homeVelocityQuery,
  listHomeCyclesQuery,
  transferCycleBody,
  updateCycleBody,
  velocityQuery,
  workspaceCyclesParams,
} from './model';
import {
  getActiveLoad,
  getCycleCapacity,
  getCycleReport,
  getCycleVelocity,
  getReachedVelocity,
  getTeamCycleVelocity,
  groupsWithFacts,
  withCapacity,
  withProgress,
} from './report';
import {
  listActiveCycles,
  listCycles,
  listPlannedCycles,
  listCompletedCycles,
  listReachedCycles,
  listReachedCompletedCycles,
  listCycleGroups,
  listReachedCycleGroups,
  getCycle,
  createCycle,
  ofProject,
  reachedBy,
  updateCycle,
  deleteCycle,
  finishCycle,
  startNextCycle,
  type CycleGroupWindow,
  type CycleStatus,
} from './service';
import {
  cycleSettings,
  cycleSettingsInput,
  readCycleSettings,
  saveCycleSettings,
} from './settings';
import { previewModeChange, setTeamCycles } from './team-mode';

function projectIds(value?: string): number[] | null {
  if (value == null || value === '') return null;
  return value
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n));
}

async function homeReach(
  workspaceId: number,
  userId: string,
  ids: string | undefined,
  headers: Headers,
) {
  if (!(await seesWorkspace(workspaceId, userId))) throw new HttpError(404, 'Workspace not found');
  return cycleReach(userId, headers, { workspaceId, ids: projectIds(ids) });
}

// What counts per assignee is read over the projects whose issues the person reads by name.
function named(reach: { counted: number[]; named: number[] }): number[] {
  if (reach.counted.length > 0 && reach.named.length === 0)
    throw new HttpError(403, 'You do not have permission to read work items');
  return reach.named;
}

function groupsWindow(query: {
  key?: CycleStatus;
  page?: number;
  pageSize?: number;
}): CycleGroupWindow {
  const limit = query.pageSize ?? DEFAULT_PAGE_SIZE;
  return { key: query.key, limit, offset: ((query.page ?? 1) - 1) * limit };
}

export const cycleRoutes = new Elysia({
  name: 'cycles',
  detail: { tags: ['Cycles'] },
})
  .use(authContext)
  .use(guards)
  // Guard for routes that address a cycle by its own id (no :projectKey in the
  // path). Set `cycle: "<action>"` in the route options.
  .macro({ cycle: cycleGuard })

  .get(
    '/projects/:projectKey/cycle-settings',
    ({ project }) => readCycleSettings({ projectId: project.id }),
    {
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: cycleSettings, ...accessErrors },
      detail: { summary: 'Read project cycle settings' },
    },
  )
  .put(
    '/projects/:projectKey/cycle-settings',
    async ({ project, user, request, body }) => {
      await assertProjectCycles(project, user, 'edit', request.headers);
      return saveCycleSettings({ projectId: project.id }, body);
    },
    {
      permission: ['cycles', 'read'],
      feature: 'cycles',
      body: cycleSettingsInput,
      response: { 200: cycleSettings, ...commonErrors, ...errors(409) },
      detail: { summary: 'Set project cycle settings', ...requiresPermission(['cycles', 'edit']) },
    },
  )
  .get(
    '/teams/:teamId/cycle-settings',
    async ({ params, user, request }) => {
      await assertTeamCycles(params.teamId, user, 'read', request, 'Team not found');
      return readCycleSettings({ teamId: params.teamId });
    },
    {
      params: teamParams,
      response: { 200: cycleSettings, ...accessErrors },
      detail: { summary: 'Read team cycle settings' },
    },
  )
  .put(
    '/teams/:teamId/cycle-settings',
    async ({ params, user, request, body }) => {
      await assertRunsTeamCycles(params.teamId, user, request.headers);
      return saveCycleSettings({ teamId: params.teamId }, body);
    },
    {
      params: teamParams,
      teamMember: true,
      body: cycleSettingsInput,
      response: { 200: cycleSettings, ...commonErrors, ...errors(409) },
      detail: { summary: 'Set team cycle settings' },
    },
  )

  // A project lists its own cycles and its team's: it plans into one kind at a time, and
  // its history keeps both. A team cycle counts the issues of every team project the
  // person reads cycles in.
  .get(
    '/projects/:projectKey/cycles',
    async ({ project, query, user, request }) => {
      const counted = await projectCounted(project, requireUser(user).id, request.headers);
      const cycles =
        query.status === 'planned'
          ? await listPlannedCycles(ofProject(project), counted)
          : await listCycles(ofProject(project), counted);
      return withCapacity(cycles, counted);
    },
    {
      query: listCyclesQuery,
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: CycleListResponse, ...commonErrors },
      detail: {
        summary: 'List cycles',
        description:
          "List a project's cycles, oldest first: its own and its team's team cycles. " +
          "A team cycle's progress counts the issues of the team's projects you read cycles in.",
        ...mcpTool('list_cycles'),
      },
    },
  )

  // Fills the cycle picker on an issue and the cycle lanes on the board. Read under
  // work items: planning an issue needs the names, not the cycle pages the `cycles`
  // resource gates.
  .get(
    '/projects/:projectKey/cycles/options',
    async ({ project }) => {
      const cycles = await listPlannedCycles(ofProject(project), [project.id]);
      return cycles.map((c) => ({ id: c.id, name: c.name, status: c.status, current: c.current }));
    },
    {
      permission: ['work_items', 'read'],
      feature: 'cycles',
      response: { 200: CycleOptionListResponse, ...accessErrors },
      detail: {
        summary: 'List cycle options',
        description: 'The cycles an issue can be planned into: id, name and status.',
      },
    },
  )

  .get(
    '/projects/:projectKey/cycles/completed',
    async ({ project, query, user, request }) => {
      const counted = await projectCounted(project, requireUser(user).id, request.headers);
      return paginate(query, (window) => listCompletedCycles(ofProject(project), counted, window));
    },
    {
      query: completedCyclesQuery,
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: CyclePageResponse, ...commonErrors },
      detail: {
        summary: 'List completed cycles',
        description: "A page of a project's finished cycles, newest first.",
      },
    },
  )

  .get(
    '/projects/:projectKey/cycles/groups',
    async ({ project, query, user, request }) => {
      const counted = await projectCounted(project, requireUser(user).id, request.headers);
      const groups = await listCycleGroups(ofProject(project), counted, groupsWindow(query));
      return groupsWithFacts(groups, counted);
    },
    {
      query: cycleGroupsQuery,
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: CycleGroupListResponse, ...commonErrors },
      detail: {
        summary: 'List cycles in groups',
        description:
          "A page of each status group of a project's cycles, its own and its team's. Load " +
          'more of one group with its `key` and `page`.',
      },
    },
  )

  .get(
    '/projects/:projectKey/cycles/velocity',
    ({ project, query }) => getCycleVelocity(project, query.count ?? 7),
    {
      query: velocityQuery,
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: CycleVelocityResponse, ...commonErrors },
      detail: {
        summary: 'Get cycle velocity',
        description:
          "The last finished cycles the project planned into, its own and its team's, oldest " +
          "first, each with the project's issues planned, " +
          'added after the start, completed and moved on to another cycle. Every count gives ' +
          'issues and story points. Use it to compare how much a team plans and finishes per cycle.',
        ...mcpTool('get_cycle_velocity'),
      },
    },
  )

  // The dashboards read the running cycles here, in one request however many they are.
  .get(
    '/projects/:projectKey/cycles/active',
    async ({ project, user, request }) => {
      const reach = await projectReach(project, requireUser(user).id, request.headers);
      const cycles = await listActiveCycles(ofProject(project), reach.counted);
      return withProgress(cycles, reach.counted);
    },
    {
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: ActiveCycleListResponse, ...accessErrors },
      detail: {
        summary: 'List the active cycles',
        description:
          "The cycles the project plans into that run today, its own or its team's, each " +
          "with its report's summary and day series, which count issues and story points. " +
          "A team cycle counts the issues of the team's projects you read cycles in.",
      },
    },
  )

  .get(
    '/projects/:projectKey/cycles/active/load',
    async ({ project, user, request }) => {
      const reach = await projectReach(project, requireUser(user).id, request.headers);
      // As a cycle's capacity: the dashboard's project has to be read by name, not only the
      // projects beside it in the team.
      if (!reach.named.includes(project.id))
        throw new HttpError(403, 'You do not have permission to read work items');
      const cycles = await listActiveCycles(ofProject(project), reach.counted);
      return getActiveLoad(cycles, reach.named);
    },
    {
      permission: ['cycles', 'read'],
      feature: 'cycles',
      response: { 200: ActiveLoadResponse, ...accessErrors },
      detail: {
        summary: 'Get the load of the active cycles',
        description:
          'What each assignee holds on the cycles the project plans into that run today, in ' +
          'issues, story points and estimate minutes, against what they completed on average ' +
          'in the last 3 finished cycles. Needs work item read too.',
      },
    },
  )

  .post(
    '/projects/:projectKey/cycles',
    async ({ project, body, user, request, set }) => {
      await assertProjectCycles(project, user, 'create', request.headers);
      set.status = 201;
      return createCycle({ projectId: project.id }, body);
    },
    {
      body: createCycleBody,
      projectMember: true,
      feature: 'cycles',
      response: { 201: CycleResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create a cycle',
        description:
          'Create a cycle in a project. Dates may overlap when parallel cycles are enabled. Refused while its team runs team cycles: use create_team_cycle.',
        ...requiresPermission(['cycles', 'create']),
        ...mcpTool('create_cycle'),
      },
    },
  )

  .post(
    '/teams/:teamId/cycles',
    async ({ params, body, user, request, set }) => {
      await assertTeamCycles(params.teamId, user, 'create', request, 'Team not found');
      set.status = 201;
      return createCycle({ teamId: params.teamId }, body);
    },
    {
      params: teamParams,
      body: createCycleBody,
      response: { 201: CycleResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create a team cycle',
        description:
          'Create a cycle of a team that runs team cycles. Any issue of its projects with ' +
          'cycles on can join it. Dates may overlap when the team enables parallel cycles. Open ' +
          'to owners and managers of the team, owners and admins of the workspace, and a role ' +
          'that grants creating team cycles.',
        ...requiresPermission(['team_cycles', 'create']),
        ...mcpTool('create_team_cycle'),
      },
    },
  )

  .get(
    '/teams/:teamId/cycles/velocity',
    async ({ params, query, user, request }) => {
      const { counted } = await assertTeamCycles(
        params.teamId,
        user,
        'read',
        request,
        'Team not found',
      );
      return getTeamCycleVelocity(params.teamId, counted, query.count ?? 7);
    },
    {
      params: teamParams,
      query: velocityQuery,
      response: { 200: CycleVelocityResponse, ...commonErrors },
      detail: {
        summary: 'Get team cycle velocity',
        description:
          "The last finished cycles of a team, oldest first, each with the issues of the team's " +
          'projects where you read cycles: planned, added after the start, completed and moved ' +
          'on to another cycle. Every count gives issues and story points. Use it to compare ' +
          'how much a team plans and finishes per cycle.',
        ...requiresPermission(['cycles', 'read']),
        ...mcpTool('get_team_cycle_velocity'),
      },
    },
  )

  // What switching the team's cycle mode would do, for the dialog that confirms it.
  .get(
    '/teams/:teamId/cycle-mode',
    async ({ params, user, request }) => {
      await assertRunsTeamCycles(params.teamId, user, request.headers);
      return previewModeChange(params.teamId);
    },
    {
      params: teamParams,
      teamMember: true,
      response: { 200: CycleModeResponse, ...accessErrors },
      detail: { summary: "Preview a switch of the team's cycle mode" },
    },
  )

  .put(
    '/teams/:teamId/cycle-mode',
    async ({ params, body, user, request }) => {
      await assertRunsTeamCycles(params.teamId, user, request.headers);
      return setTeamCycles(params.teamId, body.teamCycles, body.firstCycle, requireUser(user).id);
    },
    {
      params: teamParams,
      body: cycleModeBody,
      teamMember: true,
      response: { 200: CycleModeSwitchResponse, ...commonErrors },
      detail: {
        summary: "Switch the team's cycle mode",
        description:
          'Switch between team cycles and cycles of each project. The running cycles of the ' +
          'mode left finish now and its upcoming ones are deleted. Switching on creates the ' +
          'first team cycle and moves the open issues of the running project cycles into it; ' +
          'switching off takes the open issues off the running team cycle. Open to owners ' +
          'and managers of the team and owners and admins of its workspace.',
      },
    },
  )

  .get(
    '/cycles',
    async ({ user, query, request }) =>
      listReachedCycles(
        await cycleReach(requireUser(user).id, request.headers),
        query.status === 'planned',
      ),
    {
      query: listCyclesQuery,
      response: { 200: CrossProjectCycleListResponse, ...errors(400, 401) },
      detail: {
        summary: 'List cycles in all projects',
        description:
          'List the cycles of all projects where you can read cycles and the team cycles of ' +
          'their teams, oldest first. Each cycle names its team, and a project cycle its ' +
          "project. A team cycle's progress counts the issues of those projects. For one " +
          'project, use list_cycles. In an agent run, lists only the projects the run works in.',
        ...requiresPermission(['cycles', 'read']),
        ...mcpTool('list_cycles_all_projects'),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles',
    async ({ params, query, user, request }) => {
      const reach = await homeReach(
        params.workspaceId,
        requireUser(user).id,
        query.ids,
        request.headers,
      );
      return withCapacity(
        await listReachedCycles(reach, query.status === 'planned'),
        reach.counted,
      );
    },
    {
      params: workspaceCyclesParams,
      query: listHomeCyclesQuery,
      response: { 200: HomeCycleListResponse, ...commonErrors },
      detail: {
        summary: 'List the cycles of a workspace',
        description:
          'The cycles of the projects of the workspace where you read cycles and the team ' +
          'cycles of their teams, oldest first.',
        ...requiresPermission(['cycles', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles/completed',
    async ({ params, query, user, request }) => {
      const reach = await homeReach(
        params.workspaceId,
        requireUser(user).id,
        query.ids,
        request.headers,
      );
      return paginate(query, (window) => listReachedCompletedCycles(reach, window));
    },
    {
      params: workspaceCyclesParams,
      query: completedHomeCyclesQuery,
      response: { 200: OwnedCyclePageResponse, ...commonErrors },
      detail: {
        summary: 'List the completed cycles of a workspace',
        description: 'A page of the finished cycles of the workspace you read, newest first.',
        ...requiresPermission(['cycles', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles/groups',
    async ({ params, query, user, request }) => {
      const reach = await homeReach(
        params.workspaceId,
        requireUser(user).id,
        query.ids,
        request.headers,
      );
      const groups = await listReachedCycleGroups(reach, groupsWindow(query));
      return groupsWithFacts(groups, reach.counted);
    },
    {
      params: workspaceCyclesParams,
      query: homeCycleGroupsQuery,
      response: { 200: OwnedCycleGroupListResponse, ...commonErrors },
      detail: {
        summary: 'List the cycles of a workspace in groups',
        description:
          'A page of each status group of the cycles of the workspace you read. Load more of ' +
          'one group with its `key` and `page`.',
        ...requiresPermission(['cycles', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles/active',
    async ({ params, query, user, request }) => {
      const reach = await homeReach(
        params.workspaceId,
        requireUser(user).id,
        query.ids,
        request.headers,
      );
      return withProgress(await listActiveCycles(reachedBy(reach), reach.counted), reach.counted);
    },
    {
      params: workspaceCyclesParams,
      query: homeActiveCyclesQuery,
      response: { 200: ActiveCycleListResponse, ...commonErrors },
      detail: {
        summary: 'List the active cycles of a workspace',
        description:
          'The cycles of the workspace you read that run today, soonest end first, each with ' +
          "its report's summary and day series.",
        ...requiresPermission(['cycles', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles/active/load',
    async ({ params, query, user, request }) => {
      const reach = await homeReach(
        params.workspaceId,
        requireUser(user).id,
        query.ids,
        request.headers,
      );
      const cycles = await listActiveCycles(reachedBy(reach), reach.counted);
      return getActiveLoad(cycles, named(reach));
    },
    {
      params: workspaceCyclesParams,
      query: homeActiveCyclesQuery,
      response: { 200: ActiveLoadResponse, ...commonErrors },
      detail: {
        summary: 'Get the load of the active cycles of a workspace',
        description:
          'What each assignee holds on the cycles of the workspace you read that run today ' +
          'against their usual, added up across the cycles of several teams. Needs work item ' +
          'read too.',
        ...requiresPermission(['cycles', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles/velocity',
    async ({ params, query, user, request }) => {
      const reach = await homeReach(
        params.workspaceId,
        requireUser(user).id,
        query.ids,
        request.headers,
      );
      return getReachedVelocity(reach, query.count ?? 6);
    },
    {
      params: workspaceCyclesParams,
      query: homeVelocityQuery,
      response: { 200: HomeVelocityResponse, ...commonErrors },
      detail: {
        summary: 'Get the cycle velocity of a workspace',
        description:
          'The last finished cycles of each project with its own cycles and each team with ' +
          'team cycles in the workspace you read, oldest first, with the issues planned, ' +
          "added, completed and moved on. Owners come by team name, a team's own cycles " +
          'before its projects.',
        ...requiresPermission(['cycles', 'read']),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/cycles/permissions',
    async ({ params, user, request }) => {
      const userId = requireUser(user).id;
      if (!(await seesWorkspace(params.workspaceId, userId)))
        throw new HttpError(404, 'Workspace not found');
      return cyclePermissions(params.workspaceId, userId, request.headers);
    },
    {
      params: workspaceCyclesParams,
      response: { 200: CyclePermissionsResponse, ...accessErrors },
      detail: { summary: 'Get what you may do to the cycles of a workspace' },
    },
  )

  .get(
    '/cycles/:cycleId',
    async ({ params, hold }) => {
      const found = await getCycle(params.cycleId, hold.counted);
      if (!found) throw new HttpError(404, 'Cycle not found');
      return found;
    },
    {
      params: cycleParams,
      cycle: 'read',
      response: { 200: CycleResponse, ...commonErrors },
      detail: {
        summary: 'Get a cycle',
        description:
          "Get a cycle by id. A team cycle's progress counts the issues of the projects " +
          'where you read cycles.',
        ...mcpTool('get_cycle'),
      },
    },
  )

  .get(
    '/cycles/:cycleId/report',
    // The report names issues and totals them per assignee and label, so it also needs
    // work item read. Velocity gives counts alone and stays under cycles.
    async ({ params, hold, user }) => {
      if ('projectId' in hold.owner) {
        await assertPermission(hold.owner.projectId, user, 'work_items', 'read');
        return getCycleReport(params.cycleId, [hold.owner.projectId]);
      }
      return getCycleReport(params.cycleId, hold.named);
    },
    {
      params: cycleParams,
      cycle: 'read',
      response: { 200: CycleReportResponse, ...commonErrors },
      detail: {
        summary: 'Get a cycle report',
        description:
          "A cycle's progress, read now while it runs and at its end once finished. summary " +
          'counts the issues in scope (on the cycle, not canceled), planned before the end of ' +
          'the first day, added after it, started, completed and moved on to another cycle. ' +
          'days gives scope, started and completed per day. Also lists the added and moved ' +
          'issues, and totals per assignee and per label. Every count gives issues and story ' +
          'points. timeInColumns gives the average days a completed issue spent in each ' +
          'started column and the cycle time. ' +
          'waiting lists the open issues longest in a started column while the cycle runs. ' +
          'workload gives story points and estimate minutes per assignee against their ' +
          'average over the last 3 finished cycles. logged gives the minutes logged during ' +
          "the cycle on each assignee's issues, by anyone, against the estimate of those " +
          'issues. An upcoming cycle has no days and zero counts. A team cycle reads the ' +
          'issues of the projects where you read cycles and work items; over several projects ' +
          'it has no labels and no time per column.',
        ...mcpTool('get_cycle_report'),
      },
    },
  )

  .get(
    '/cycles/:cycleId/capacity',
    // Per assignee, like the report, so it needs work item read too.
    async ({ params, hold, user }) => {
      if ('projectId' in hold.owner) {
        await assertPermission(hold.owner.projectId, user, 'work_items', 'read');
        return getCycleCapacity(params.cycleId, [hold.owner.projectId]);
      }
      return getCycleCapacity(params.cycleId, hold.named);
    },
    {
      params: cycleParams,
      cycle: 'read',
      response: { 200: CycleCapacityResponse, ...commonErrors },
      detail: {
        summary: 'Get a cycle capacity',
        description:
          'What a cycle holds now against what the finished cycles before it completed on ' +
          'average, the last 3 of its project or team. planned counts the issues on the ' +
          'cycle that are not canceled, with their story points and estimate minutes; usual ' +
          'is the same of the completed issues, averaged, and null with no finished cycle ' +
          'before it. people gives both per assignee, a person averaged over the cycles in ' +
          'which they had issues. A team cycle reads the issues of the projects where you ' +
          'read cycles and work items.',
        ...mcpTool('get_cycle_capacity'),
      },
    },
  )

  .patch(
    '/cycles/:cycleId',
    async ({ params, body, hold }) => {
      const updated = await updateCycle(params.cycleId, body, hold.counted);
      if (!updated) throw new HttpError(404, 'Cycle not found');
      return updated;
    },
    {
      params: cycleParams,
      body: updateCycleBody,
      cycle: 'edit',
      response: { 200: CycleResponse, ...commonErrors },
      detail: {
        summary: 'Update a cycle',
        description:
          'Update a cycle. Dates may overlap if the project or team enables parallel cycles.',
        ...mcpTool('update_cycle'),
      },
    },
  )

  .delete(
    '/cycles/:cycleId',
    async ({ params }) => {
      await deleteCycle(params.cycleId);
      return noContent();
    },
    {
      params: cycleParams,
      cycle: 'delete',
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete a cycle',
        description: 'Delete a cycle. Its issues stay, with no cycle.',
        ...mcpTool('delete_cycle'),
      },
    },
  )

  .post(
    '/cycles/:cycleId/finish',
    async ({ params, hold }) => {
      const finished = await finishCycle(params.cycleId, hold.counted);
      if (!finished) throw new HttpError(404, 'Cycle not found');
      return finished;
    },
    {
      params: cycleParams,
      cycle: 'edit',
      response: { 200: CycleResponse, ...commonErrors },
      detail: {
        summary: 'Finish a cycle',
        description:
          'Close a running cycle before its planned end date. This is final: the cycle cannot ' +
          'reopen, and it keeps its planned end date and its issues.',
        ...mcpTool('finish_cycle', { destructiveHint: true }),
      },
    },
  )

  .post(
    '/cycles/:cycleId/start-next',
    async ({ params, user, hold }) => {
      const started = await startNextCycle(params.cycleId, hold.counted);
      if (!started) throw new HttpError(404, 'Cycle not found');
      const moved = await transferCycleIssues(
        hold.counted,
        params.cycleId,
        started.id,
        requireUser(user).id,
      );
      // Read back after the transfer, so the started cycle carries the issues it
      // just received in its progress counts.
      return { cycle: (await getCycle(started.id, hold.counted)) ?? started, moved };
    },
    {
      params: cycleParams,
      cycle: 'edit',
      response: { 200: StartNextCycleResponse, ...commonErrors },
      detail: {
        summary: 'Start the next cycle today',
        description:
          'Finish the running cycle and start the next upcoming cycle of its project or team ' +
          'today. Unfinished issues move to the new cycle, of a team cycle those of the ' +
          'projects where you read cycles. The new cycle keeps its planned end date.',
        ...mcpTool('start_next_cycle', { destructiveHint: true }),
      },
    },
  )

  .post(
    '/cycles/:cycleId/transfer',
    // The cycle guard resolved the projects whose issues the person moves.
    async ({ params, body, user, hold }) => {
      const moved = await transferCycleIssues(
        hold.counted,
        params.cycleId,
        body.targetCycleId ?? null,
        requireUser(user).id,
      );
      return { moved };
    },
    {
      params: cycleParams,
      body: transferCycleBody,
      cycle: 'edit',
      response: { 200: TransferCycleResponse, ...commonErrors },
      detail: {
        summary: 'Transfer unfinished issues',
        description:
          "Move the cycle's issues that are not completed or canceled to another cycle, or to no " +
          'cycle. Completed and canceled issues stay. Of a team cycle, moves the issues of the ' +
          'projects where you read cycles.',
        ...mcpTool('transfer_cycle_issues', { additive: false }),
      },
    },
  );
