import { Elysia, t } from 'elysia';
import { noContent, sseFrame, sseResponse } from '#shared/http';
import { guards, requiresPermission } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import {
  projectAccesses,
  projectsWithPermission,
  requireUser,
  type TeamMembership,
} from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import { teamParams } from '#modules/teams/model';
import { workspaceParams } from '#modules/workspaces/model';
import { AvatarResponse, uploadAvatarBody } from '#modules/avatars/model';
import { clearUserAvatar, replaceUserAvatar } from '#modules/avatars/service';
import { runsTeam } from '#modules/teams/service';
import { paginate } from '#shared/pagination';
import { valueList } from '#shared/schemas';
import {
  listAgents,
  listHomeChatAgents,
  homeChatAccess,
  listProjectAgents,
  createAgent,
  updateAgent,
  deleteAgent,
  regenerateKey,
  getAgentById,
  agentScopeOf,
  agentsForCaller,
  memberProjectIds,
  assertFullAgentAccess,
  queueApiRun,
  listWorkspaceAgents,
  workspaceAgentProviders,
  workspaceAgentScope,
  type AgentKind,
  type AgentTriggerKind,
  type WorkspaceAgentPick,
} from './service';
import {
  AgentAnalyticsResponse,
  TeamAgentAnalyticsResponse,
  AgentRunPageResponse,
  AgentTraceDetailResponse,
  AgentTracePageResponse,
  AiAgentListResponse,
  AiAgentPageResponse,
  AgentProviderOptionsResponse,
  HomeChatAgentListResponse,
  HomeChatAccessResponse,
  ProjectAgentListResponse,
  AiAgentResponse,
  ChatAgentRankingResponse,
  ChatMessagesResponse,
  ChatThreadListResponse,
  CreateAgentResponse,
  renameThreadBody,
  RegenerateKeyResponse,
  QueuedApiRunResponse,
  agentListQuery,
  apiRunBody,
  agentParams,
  analyticsQuery,
  workspaceAnalyticsQuery,
  createAgentBody,
  homeAgentParams,
  homeChatQuery,
  homeThreadListQuery,
  homeThreadParams,
  projectAgentParams,
  runBody,
  runsQuery,
  setAgentProjectsBody,
  threadListQuery,
  threadPageQuery,
  threadParams,
  traceParams,
  tracesQuery,
  updateAgentBody,
  workspaceAgentOptionsQuery,
  workspaceAgentPageQuery,
} from './model';
import { streamAgent, type AgentRunEvent, type RunOpts } from './runtime';
import { QUEUED_POLL_SECONDS } from './run-queue';
import { peoplePreamble } from './prompt/run-context';
import { attachmentPreamble, chartPreamble } from './prompt/framing';
import type { SessionUser } from '#shared/auth-context';
import { listAgentRuns } from './run-queue';
import { getAgentTrace, isOwnChatWithoutProject, listAgentTraces } from './runtime/traces';
import { visibleRun } from '../runner/run-events';
import { assertManagesRun } from '../queue/service';
import {
  analyticsProjects,
  getAgentAnalytics,
  onlyProjects,
  queryProjectIds,
  workspaceScope,
} from './runtime/analytics';
import { homeChatGuard } from '../home-chat';
import { listThreads } from '../chat-history';
import { rankChatAgents } from '../chat-ranking';
import { isOwnChatThread } from './runtime/thread-ids';
import {
  deleteThread,
  projectChatAgent,
  renameThread,
  starThread,
  threadMessages,
} from './chat-threads';

const agentPick = (query: { teamIds?: string; projectIds?: string }): WorkspaceAgentPick => ({
  teamIds: valueList(query.teamIds)?.map(Number),
  projectIds: valueList(query.projectIds)?.map(Number),
});

// Run options for an interactive chat run (the test chat): the caller owns the memory
// thread and is named to the agent as the requester. A supplied thread id must be one
// issued to this caller for this agent — anyone else's chat, and the threads of the
// autonomous runs, read as not found.
function chatRunOpts(user: SessionUser | null, agentId: number, threadId?: string): RunOpts {
  const caller = requireUser(user);
  if (threadId != null && !isOwnChatThread(threadId, agentId, caller.id)) {
    throw new HttpError(404, 'Thread not found');
  }
  return {
    callerUserId: caller.id,
    threadId: threadId ?? null,
    contextPreamble:
      peoplePreamble({
        requester: {
          name: user?.name ?? caller.email ?? 'User',
          username: user?.username ?? null,
        },
      }) +
      chartPreamble() +
      attachmentPreamble(),
  };
}

async function* runFrames(events: AsyncIterable<AgentRunEvent>): AsyncGenerator<string> {
  for await (const event of events) yield sseFrame(event);
}

const DEFAULT_ANALYTICS_DAYS = 30;

// Whether the caller may read the traces of that project: an owner or a manager of the
// team reads every project the agent works in, anyone else only a project they belong to
// themselves. The list names the project in the query and one trace carries it in its own
// metadata. The routes let the caller's own chat with no project past this check.
async function assertTraceScope(
  membership: TeamMembership,
  projectId: number | null,
): Promise<void> {
  if (runsTeam(membership.role)) return;
  const mine =
    projectId != null &&
    (await memberProjectIds(membership.teamId, membership.userId)).includes(projectId);
  if (!mine) {
    throw new HttpError(403, 'You can only read the traces of a project you are a member of');
  }
}

// The agent a :agentId path addresses, scoped by agentScopeOf — one of another team, and
// one of a project the caller is not in, both read as missing.
async function requireVisibleAgent(agentId: number, membership: TeamMembership) {
  const agent = await getAgentById(agentId, membership.teamId, agentScopeOf(membership));
  if (!agent) throw new HttpError(404, 'Agent not found');
  return agent;
}

// The projects the caller may put the agent in: an owner or a manager of the team
// reaches every project it owns, anyone else only the projects they are a member of
// themselves. A project outside that set is refused. One the agent already works in
// and the caller is not a member of is kept, so a partial view never detaches it. The
// agent as the caller reads it lists such a project when they reach it without being a
// member, so sending that list back is accepted.
async function resolveAgentProjects(
  membership: TeamMembership,
  next: number[] | undefined,
  current: { id: number }[],
): Promise<number[] | undefined> {
  if (next == null || runsTeam(membership.role)) return next;
  const mine = new Set(await memberProjectIds(membership.teamId, membership.userId));
  const kept = current.filter((p) => !mine.has(p.id)).map((p) => p.id);
  const others = next.filter((id) => !mine.has(id));
  const refused = () =>
    new HttpError(403, 'You can only attach an agent to a project you are a member of');
  if (others.some((id) => !kept.includes(id))) throw refused();
  if (others.length > 0) {
    const reached = await projectAccesses(membership.userId, {
      projectIds: others,
      includeArchived: true,
    });
    if (others.some((id) => !reached.has(id))) throw refused();
  }
  return [...next, ...kept];
}

// An agent belongs to a team, so managing it — creating, editing, attaching it to a
// project, reading its key — sits under :teamId, gated by the ai_agents resource on the
// team: its owner and managers always, an owner of one of its projects always, another
// member when a project role of theirs grants it. One path carries one guard; a second
// one under the project would need its own answer for a project member who holds no
// rights in the team.
//
// The permission is merged from every project role the caller holds in the team, so it
// says what they may do, not which agents they may do it to. Which ones is
// requireVisibleAgent above: everyone but an owner or a manager of the team reaches
// only the agents working in a project they belong to, and resolveAgentProjects bounds
// where they may put one the same way.
//
// Running an agent and chatting with it stay under :projectKey. Both act inside one
// project, which is what the permission check and the agent's tools are bound to.
export const aiAgentRoutes = new Elysia({ name: 'ai-agents', detail: { tags: ['AI Agents'] } })
  .use(authContext)
  .use(guards)
  .get(
    '/teams/:teamId/ai-agents',
    async ({ membership, query: { projectId } }) => {
      const agents = await agentsForCaller(
        membership,
        await listAgents(membership.teamId, projectId, agentScopeOf(membership)),
      );
      // A project the caller does not reach finds none, or the list would tell who works in it.
      return projectId == null
        ? agents
        : agents.filter((agent) => agent.projects.some((p) => p.id === projectId));
    },
    {
      params: teamParams,
      query: agentListQuery,
      teamPermission: ['ai_agents', 'read'],
      response: { 200: AiAgentListResponse, ...accessErrors },
      detail: {
        summary: 'List AI agents',
        description: "List the team's AI agents with their config.",
        ...mcpTool('list_ai_agents'),
      },
    },
  )

  .get(
    '/teams/:teamId/ai-agents/:agentId',
    async ({ params, membership }) => {
      const [agent] = await agentsForCaller(membership, [
        await requireVisibleAgent(params.agentId, membership),
      ]);
      return agent;
    },
    {
      params: agentParams,
      teamPermission: ['ai_agents', 'read'],
      response: { 200: AiAgentResponse, ...commonErrors },
      detail: {
        summary: 'Get an AI agent',
        description: 'Get an AI agent by id with its config.',
        ...mcpTool('get_ai_agent'),
      },
    },
  )

  // Creates an agent. An external agent also gets its first API key, returned once
  // here and never available again (regenerate to get a new one); an internal agent
  // runs in-process and has no key, so apiKey comes back null.
  .post(
    '/teams/:teamId/ai-agents',
    async ({ membership, body, set, user }) => {
      const projectIds = await resolveAgentProjects(membership, body.projectIds, []);
      set.status = 201;
      const created = await createAgent(membership.teamId, {
        ...body,
        projectIds,
        ownerUserId: requireUser(user).id,
      });
      const [agent] = await agentsForCaller(membership, [created.agent]);
      return { ...created, agent };
    },
    {
      params: teamParams,
      body: createAgentBody,
      teamPermission: ['ai_agents', 'create'],
      response: { 201: CreateAgentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create an AI agent',
        description: "Create an AI agent. For kind 'external', the API key is returned only once.",
        ...mcpTool('create_ai_agent'),
      },
    },
  )

  .patch(
    '/teams/:teamId/ai-agents/:agentId',
    async ({ params, membership, body }) => {
      const current = await requireVisibleAgent(params.agentId, membership);
      await assertFullAgentAccess(membership, params.agentId);
      const projectIds = await resolveAgentProjects(membership, body.projectIds, current.projects);
      const agent = await updateAgent(params.agentId, membership.teamId, { ...body, projectIds });
      if (!agent) throw new HttpError(404, 'Agent not found');
      const [shown] = await agentsForCaller(membership, [agent]);
      return shown;
    },
    {
      body: updateAgentBody,
      params: agentParams,
      teamPermission: ['ai_agents', 'edit'],
      response: { 200: AiAgentResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update an AI agent',
        description: "Update an AI agent's name, username, projects or model config.",
        ...mcpTool('update_ai_agent'),
      },
    },
  )

  // The projects of the team the agent works in. Membership is what lets its key reach
  // a project, so this is both the attach and the detach: the set is replaced.
  .put(
    '/teams/:teamId/ai-agents/:agentId/projects',
    async ({ params, membership, body }) => {
      const current = await requireVisibleAgent(params.agentId, membership);
      const projectIds = await resolveAgentProjects(membership, body.projectIds, current.projects);
      const agent = await updateAgent(params.agentId, membership.teamId, { projectIds });
      if (!agent) throw new HttpError(404, 'Agent not found');
      const [shown] = await agentsForCaller(membership, [agent]);
      return shown;
    },
    {
      body: setAgentProjectsBody,
      params: agentParams,
      teamPermission: ['ai_agents', 'edit'],
      response: { 200: AiAgentResponse, ...commonErrors },
      detail: {
        summary: "Set an AI agent's projects",
        description:
          'Set the team projects an agent works in. A project of another team is refused. A ' +
          'project you are not a member of is refused, unless you are a team owner or manager, ' +
          'or the agent already works in it and you reach it. A team owner or manager replaces ' +
          'the whole set. Anyone else replaces only the projects they are a member of: one left ' +
          'out is detached, and one they are not a member of stays attached.',
        ...mcpTool('set_ai_agent_projects'),
      },
    },
  )

  // Rotates the agent's API key and returns the new secret once. Only external agents
  // have a key; regenerating on an internal agent is a 400.
  .post(
    '/teams/:teamId/ai-agents/:agentId/regenerate-key',
    async ({ params, membership }) => {
      const agent = await requireVisibleAgent(params.agentId, membership);
      await assertFullAgentAccess(membership, params.agentId);
      if (agent.kind !== 'external')
        throw new HttpError(400, 'Internal agents do not use an API key');
      const apiKey = await regenerateKey(params.agentId, membership.teamId);
      if (apiKey == null) throw new HttpError(404, 'Agent not found');
      return { apiKey };
    },
    {
      params: agentParams,
      teamPermission: ['ai_agents', 'edit'],
      response: { 200: RegenerateKeyResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Regenerate the API key',
        description:
          "Rotate an external agent's API key. Returns the new key only once. Two rotations " +
          'at the same time keep one key: the other answers 409.',
        // Rotating invalidates the previous key, which cannot be recovered.
        ...mcpTool('regenerate_ai_agent_key', { destructiveHint: true }),
      },
    },
  )

  // The avatar is its bot user's image, so every place that shows the agent through its
  // user shows it.
  .post(
    '/teams/:teamId/ai-agents/:agentId/avatar',
    async ({ params, membership, body }) => {
      const agent = await requireVisibleAgent(params.agentId, membership);
      await assertFullAgentAccess(membership, params.agentId);
      return { image: await replaceUserAvatar(agent.userId, agent.image, body.file) };
    },
    {
      params: agentParams,
      body: uploadAvatarBody,
      teamPermission: ['ai_agents', 'edit'],
      response: { 200: AvatarResponse, ...commonErrors, ...errors(413, 502) },
      detail: {
        summary: "Upload an AI agent's avatar",
        description:
          'Set the image an agent shows in place of its initial: a PNG, JPEG, GIF, WebP or ' +
          'AVIF file.',
      },
    },
  )

  .delete(
    '/teams/:teamId/ai-agents/:agentId/avatar',
    async ({ params, membership }) => {
      const agent = await requireVisibleAgent(params.agentId, membership);
      await assertFullAgentAccess(membership, params.agentId);
      await clearUserAvatar(agent.userId, agent.image);
      return noContent();
    },
    {
      params: agentParams,
      teamPermission: ['ai_agents', 'edit'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: "Remove an AI agent's avatar" },
    },
  )

  // The agent's run history: the triggered runs (a mention or a delegation) queued for
  // it, newest first, paginated. Test-chat runs are not recorded here. A run carries
  // the prompt it was given and what it answered, so it is bounded to the projects the
  // reader is a member of — seeing the agent is not seeing what it did everywhere.
  .get(
    '/teams/:teamId/ai-agents/:agentId/runs',
    async ({ params, membership, query }) => {
      await requireVisibleAgent(params.agentId, membership);
      const projectIds = runsTeam(membership.role)
        ? undefined
        : await memberProjectIds(membership.teamId, membership.userId);
      return listAgentRuns(params.agentId, membership.userId, {
        before: query.before,
        limit: query.limit,
        projectIds,
      });
    },
    {
      params: agentParams,
      query: runsQuery,
      teamPermission: ['ai_agents', 'read'],
      response: { 200: AgentRunPageResponse, ...commonErrors },
      detail: {
        summary: 'List agent runs',
        description:
          "List an agent's triggered runs. An owner or a manager of the team sees them all; " +
          'anyone else only the runs that happened in a project they belong to.',
      },
    },
  )

  // The traces of the agent's runs: what the model and the tools were called with at
  // every step, recorded by the runtime. A run of the queue carries its runId, so the
  // run history and its trace name each other.
  .get(
    '/teams/:teamId/ai-agents/:agentId/traces',
    async ({ params, membership, query }) => {
      await requireVisibleAgent(params.agentId, membership);
      const ownChats = query.projectId == null && !runsTeam(membership.role);
      if (!ownChats) await assertTraceScope(membership, query.projectId ?? null);
      return paginate(query, (window) =>
        listAgentTraces(params.agentId, membership.userId, {
          ...window,
          projectId: query.projectId,
          ownChats,
        }),
      );
    },
    {
      params: agentParams,
      query: tracesQuery,
      teamPermission: ['ai_agents', 'read'],
      response: { 200: AgentTracePageResponse, ...commonErrors },
      detail: {
        summary: 'List agent traces',
        description:
          "One page of the traces of an agent's runs, newest first. An owner or a manager of " +
          'the team reads them all; anyone else names a project they belong to, or names ' +
          'none to read their own chats that no single project holds. A chat run is read ' +
          'only by the member who chatted.',
      },
    },
  )

  .get(
    '/teams/:teamId/ai-agents/:agentId/traces/:traceId',
    async ({ params, membership }) => {
      await requireVisibleAgent(params.agentId, membership);
      const trace = await getAgentTrace(params.agentId, params.traceId, membership.userId);
      if (!trace) throw new HttpError(404, 'Trace not found');
      if (!(await isOwnChatWithoutProject(params.traceId, membership.userId))) {
        await assertTraceScope(membership, trace.trace.projectId);
      }
      // The trace of a queued run holds its steps, read as the run's own trace routes read them.
      if (trace.trace.runId != null) {
        const run = await visibleRun(trace.trace.runId, membership.userId);
        if (!run) throw new HttpError(404, 'Trace not found');
        await assertManagesRun(run, membership.userId);
      }
      return trace;
    },
    {
      params: traceParams,
      teamPermission: ['ai_agents', 'read'],
      response: { 200: AgentTraceDetailResponse, ...commonErrors },
      detail: {
        summary: 'Read an agent trace',
        description:
          'Every step of one trace, oldest first: the run, the model calls it made, and the ' +
          'tools it used, each with what it was given and what it returned. The trace of a ' +
          'queued run also takes creating or changing agents in its project, unless the caller ' +
          "runs the team, owns the project or is the run's initiator.",
      },
    },
  )

  .get(
    '/teams/:teamId/agent-analytics',
    async ({ membership, query }) => {
      const scope = {
        teamIds: [membership.teamId],
        projectIds: await projectsWithPermission(membership, 'agent_usage', 'read'),
      };
      const [analytics, readableProjects] = await Promise.all([
        getAgentAnalytics(
          onlyProjects(scope, queryProjectIds(query.projectIds)),
          query.days ?? DEFAULT_ANALYTICS_DAYS,
        ),
        analyticsProjects(scope),
      ]);
      return { ...analytics, readableProjects };
    },
    {
      params: teamParams,
      query: analyticsQuery,
      teamPermission: ['agent_usage', 'read'],
      response: { 200: TeamAgentAnalyticsResponse, ...commonErrors },
      detail: {
        summary: 'Read the agent dashboard of a team',
        description:
          'Runs, tokens and model cost of the agents of the team, over the last `days` days ' +
          'beside the same span before it. An owner or a manager of the team reads every ' +
          'project; anyone else the projects where their role grants agent_usage read. ' +
          '`projectIds` narrows it to some of them.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/agent-analytics',
    async ({ standing, query }) =>
      getAgentAnalytics(
        await workspaceScope(standing.workspaceId),
        query.days ?? DEFAULT_ANALYTICS_DAYS,
      ),
    {
      workspaceManager: true,
      params: workspaceParams,
      query: workspaceAnalyticsQuery,
      response: { 200: AgentAnalyticsResponse, ...commonErrors },
      detail: {
        summary: 'Read the agent dashboard of a workspace',
        description:
          'The agent dashboard over every team of a workspace you manage, with the teams ' +
          'compared in `teams`.',
      },
    },
  )

  .delete(
    '/teams/:teamId/ai-agents/:agentId',
    async ({ params, membership }) => {
      await requireVisibleAgent(params.agentId, membership);
      await assertFullAgentAccess(membership, params.agentId);
      const ok = await deleteAgent(params.agentId, membership.teamId);
      if (!ok) throw new HttpError(404, 'Agent not found');
      return noContent();
    },
    {
      params: agentParams,
      teamPermission: ['ai_agents', 'delete'],
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete an AI agent',
        description: 'Permanently delete an AI agent and its bot user.',
        ...mcpTool('delete_ai_agent'),
      },
    },
  )

  .get('/projects/:projectKey/ai-agents/options', ({ project }) => listProjectAgents(project.id), {
    projectMember: true,
    response: { 200: ProjectAgentListResponse, ...accessErrors },
    detail: {
      summary: "List a project's agents",
      description: 'Their id, name, kind and model, for any member of the project.',
    },
  })

  .get(
    '/workspaces/:workspaceId/ai-agents',
    async ({ user, params, query, request }) => {
      const userId = requireUser(user).id;
      const scope = await workspaceAgentScope(
        userId,
        params.workspaceId,
        agentPick(query),
        request.headers,
      );
      return paginate(query, (window) =>
        listWorkspaceAgents(userId, scope, window, {
          search: query.search,
          kinds: valueList(query.kind) as AgentKind[] | undefined,
          triggers: valueList(query.trigger) as AgentTriggerKind[] | undefined,
          providers: valueList(query.provider),
          newProjects: valueList(query.newProjects)?.map((value) => value === 'on'),
        }),
      );
    },
    {
      params: workspaceParams,
      query: workspaceAgentPageQuery,
      response: { 200: AiAgentPageResponse, ...commonErrors },
      detail: {
        summary: "List the AI agents of a workspace's teams",
        description:
          "List the AI agents of the workspace's teams you read agents in, as each team's agent " +
          'list shows them, one page at a time, by name; by team or project, text in the name, ' +
          'handle or model, kind, trigger, model provider and whether the team adds them to its ' +
          'new projects. ' +
          'For one team, use list_ai_agents.',
        ...requiresPermission(['ai_agents', 'read']),
        ...mcpTool('list_workspace_ai_agents'),
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/ai-agents/providers/options',
    async ({ user, params, query, request }) => {
      const userId = requireUser(user).id;
      const scope = await workspaceAgentScope(
        userId,
        params.workspaceId,
        agentPick(query),
        request.headers,
      );
      return workspaceAgentProviders(userId, scope);
    },
    {
      params: workspaceParams,
      query: workspaceAgentOptionsQuery,
      response: { 200: AgentProviderOptionsResponse, ...commonErrors },
      detail: {
        summary: "List the model providers of a workspace's AI agents",
        description:
          'The model providers of the agents list_workspace_ai_agents can list, by label: the ' +
          'values it takes in `provider`.',
        ...requiresPermission(['ai_agents', 'read']),
        ...mcpTool('list_workspace_ai_agent_providers'),
      },
    },
  )

  // The answer is not waited for: a run can take longer than a proxy holds a quiet
  // request open, or than an MCP client waits for a tool result.
  .post(
    '/projects/:projectKey/ai-agents/:agentId/run',
    async ({ params, project, body, user, set }) => {
      const runId = await queueApiRun(
        params.agentId,
        project.id,
        body.prompt,
        requireUser(user).id,
      );
      set.status = 202;
      return { runId, status: 'queued' as const, retryAfterSeconds: QUEUED_POLL_SECONDS };
    },
    {
      body: apiRunBody,
      params: projectAgentParams,
      permission: ['ai_agents', 'read'],
      response: { 202: QueuedApiRunResponse, ...commonErrors },
      detail: {
        summary: 'Run an AI agent',
        description:
          'Queue an agent run with prompt as the task and return the run id at once. The run ' +
          "appears in the agent's run history. Call get_agent_run after each retryAfterSeconds " +
          'until status is success, failed or ' +
          'canceled. An agent with chat turned off returns 403.',
        ...mcpTool('run_ai_agent'),
      },
    },
  )

  // Same as /run but streams the response as Server-Sent Events: one `data:` line
  // per JSON-encoded AgentRunEvent (the thread, text chunks, the tools the agent uses, then
  // a final `done`). Lets the UI show the answer and what the agent is doing as it happens.
  // Errors mid-stream arrive as an `error` event.
  //
  // The run is bound to this connection: the caller dropping it — by pressing stop in
  // the chat, or by closing the page — aborts the run instead of leaving it going with
  // nobody reading it.
  .post(
    '/projects/:projectKey/ai-agents/:agentId/run/stream',
    ({ params, project, body, user, request }) =>
      sseResponse(
        runFrames(
          streamAgent(
            params.agentId,
            [project.id],
            body.prompt,
            chatRunOpts(user, params.agentId, body.threadId),
            request.signal,
          ),
        ),
      ),
    {
      body: runBody,
      params: projectAgentParams,
      permission: ['ai_agents', 'read'],
      response: {
        // The success body is an SSE stream (text/event-stream), returned as a raw
        // Response, so it is not a JSON shape the validator can describe.
        200: t.Any(),
        ...commonErrors,
      },
      detail: {
        summary: 'Run an AI agent (stream)',
        description:
          "Stream an internal AI agent's response as it is generated. An agent with chat " +
          'turned off answers with an `error` event.',
      },
    },
  )

  // The caller's own chat threads with the agents of this project, newest first, a page at
  // a time. Scoped to the caller (the thread's owner), so a user only sees their own
  // conversations. `q` searches them and `favorites` returns the starred ones instead.
  .get(
    '/projects/:projectKey/ai-agents/threads',
    async ({ project, query, user }) =>
      listThreads(requireUser(user).id, await listProjectAgents(project.id), query),
    {
      query: threadListQuery,
      permission: ['ai_agents', 'read'],
      response: { 200: ChatThreadListResponse, ...commonErrors },
      detail: { summary: "List chat threads with a project's agents" },
    },
  )

  // The same with one agent.
  .get(
    '/projects/:projectKey/ai-agents/:agentId/threads',
    async ({ params, project, query, user }) =>
      listThreads(
        requireUser(user).id,
        [await projectChatAgent(params.agentId, project.id)],
        query,
      ),
    {
      params: projectAgentParams,
      query: threadListQuery,
      permission: ['ai_agents', 'read'],
      response: { 200: ChatThreadListResponse, ...commonErrors },
      detail: { summary: 'List chat threads' },
    },
  )

  .get(
    '/projects/:projectKey/ai-agents/ranking',
    async ({ project, user }) =>
      rankChatAgents(requireUser(user).id, await listProjectAgents(project.id)),
    {
      permission: ['ai_agents', 'read'],
      response: { 200: ChatAgentRankingResponse, ...accessErrors },
      detail: { summary: "Rank a project's agents for a new chat" },
    },
  )

  // Stars one of the caller's conversations, so it stays in the favorites group of the
  // history. Scoped the same way as reading it: a thread that is not the caller's own
  // with this agent is a 404.
  .put(
    '/projects/:projectKey/ai-agents/:agentId/threads/:threadId/favorite',
    async ({ params, project, user }) => {
      const agent = await projectChatAgent(params.agentId, project.id);
      await starThread(agent, requireUser(user).id, params.threadId, true);
      return noContent();
    },
    {
      params: threadParams,
      permission: ['ai_agents', 'read'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Star a chat thread' },
    },
  )

  .delete(
    '/projects/:projectKey/ai-agents/:agentId/threads/:threadId/favorite',
    async ({ params, project, user }) => {
      const agent = await projectChatAgent(params.agentId, project.id);
      await starThread(agent, requireUser(user).id, params.threadId, false);
      return noContent();
    },
    {
      params: threadParams,
      permission: ['ai_agents', 'read'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Unstar a chat thread' },
    },
  )

  // The transcript of one of the caller's chat threads, to restore the conversation
  // in the UI. 404 when the thread does not exist or is not owned by the caller.
  .get(
    '/projects/:projectKey/ai-agents/:agentId/threads/:threadId/messages',
    async ({ params, project, query, user }) => {
      const agent = await projectChatAgent(params.agentId, project.id);
      return threadMessages(agent, requireUser(user).id, params.threadId, query.page);
    },
    {
      params: threadParams,
      query: threadPageQuery,
      permission: ['ai_agents', 'read'],
      response: { 200: ChatMessagesResponse, ...commonErrors },
      detail: { summary: 'Get thread messages' },
    },
  )

  // Renames one of the caller's chat threads. Scoped the same way as reading it: a
  // thread owned by another user is a 404.
  .patch(
    '/projects/:projectKey/ai-agents/:agentId/threads/:threadId',
    async ({ params, project, body, user }) => {
      const agent = await projectChatAgent(params.agentId, project.id);
      await renameThread(agent, requireUser(user).id, params.threadId, body.title);
      return noContent();
    },
    {
      params: threadParams,
      body: renameThreadBody,
      permission: ['ai_agents', 'read'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Rename a chat thread' },
    },
  )

  // Deletes one of the caller's chat threads with its messages. Scoped the same way as
  // reading it: a thread owned by another user is a 404.
  .delete(
    '/projects/:projectKey/ai-agents/:agentId/threads/:threadId',
    async ({ params, project, user }) => {
      const agent = await projectChatAgent(params.agentId, project.id);
      await deleteThread(agent, requireUser(user).id, params.threadId);
      return noContent();
    },
    {
      params: threadParams,
      permission: ['ai_agents', 'read'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete a chat thread' },
    },
  )

  // A chat held outside any project, from the home page. It works in every project the
  // agent shares with the caller where the caller may chat with agents (homeChatGuard), so
  // its routes name the agent alone. They mirror the project routes above.
  .use(homeChatGuard)
  .get(
    '/ai-agents',
    async ({ query, user }) => listHomeChatAgents(requireUser(user).id, query.workspaceId),
    {
      query: homeChatQuery,
      response: { 200: HomeChatAgentListResponse, ...errors(400, 401) },
      detail: {
        ...requiresPermission(['ai_agents', 'read']),
        summary: 'List the agents you can chat with',
        description:
          'The agents working in a project where you may chat with agents, each with those ' +
          'projects and its team and workspace.',
      },
    },
  )

  .get(
    '/ai-agents/access',
    ({ query, user }) => homeChatAccess(requireUser(user).id, query.workspaceId),
    {
      query: homeChatQuery,
      response: { 200: HomeChatAccessResponse, ...errors(400, 401) },
      detail: {
        summary: 'Read what you may do with agents outside a project',
        description:
          'Whether you may chat with agents in any project, and the ids of the teams you may ' +
          'create an agent in.',
      },
    },
  )

  .post(
    '/ai-agents/:agentId/run/stream',
    ({ params, chatProjectIds, body, user, request }) =>
      sseResponse(
        runFrames(
          streamAgent(
            params.agentId,
            chatProjectIds,
            body.prompt,
            { ...chatRunOpts(user, params.agentId, body.threadId), acrossProjects: true },
            request.signal,
          ),
        ),
      ),
    {
      body: runBody,
      params: homeAgentParams,
      homeChat: true,
      response: { 200: t.Any(), ...commonErrors },
      detail: {
        summary: 'Run an AI agent across your projects (stream)',
        description:
          "Stream an internal AI agent's response, working in every project it shares with " +
          'you where you may chat with agents.',
      },
    },
  )

  .get(
    '/ai-agents/threads',
    async ({ query, user }) => {
      const caller = requireUser(user);
      return listThreads(caller.id, await listHomeChatAgents(caller.id, query.workspaceId), query);
    },
    {
      query: homeThreadListQuery,
      response: { 200: ChatThreadListResponse, ...errors(400, 401) },
      detail: {
        ...requiresPermission(['ai_agents', 'read']),
        summary: 'List chat threads with the agents you can chat with',
      },
    },
  )

  .get(
    '/ai-agents/ranking',
    async ({ query, user }) => {
      const caller = requireUser(user);
      return rankChatAgents(caller.id, await listHomeChatAgents(caller.id, query.workspaceId));
    },
    {
      query: homeChatQuery,
      response: { 200: ChatAgentRankingResponse, ...errors(400, 401) },
      detail: {
        ...requiresPermission(['ai_agents', 'read']),
        summary: 'Rank the agents you can chat with for a new chat',
      },
    },
  )

  .put(
    '/ai-agents/:agentId/threads/:threadId/favorite',
    async ({ params, chatAgent, user }) => {
      await starThread(chatAgent, requireUser(user).id, params.threadId, true);
      return noContent();
    },
    {
      params: homeThreadParams,
      homeChat: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Star a chat thread outside a project' },
    },
  )

  .delete(
    '/ai-agents/:agentId/threads/:threadId/favorite',
    async ({ params, chatAgent, user }) => {
      await starThread(chatAgent, requireUser(user).id, params.threadId, false);
      return noContent();
    },
    {
      params: homeThreadParams,
      homeChat: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Unstar a chat thread outside a project' },
    },
  )

  .get(
    '/ai-agents/:agentId/threads/:threadId/messages',
    async ({ params, chatAgent, query, user }) =>
      threadMessages(chatAgent, requireUser(user).id, params.threadId, query.page),
    {
      params: homeThreadParams,
      query: threadPageQuery,
      homeChat: true,
      response: { 200: ChatMessagesResponse, ...commonErrors },
      detail: { summary: 'Get thread messages outside a project' },
    },
  )

  .patch(
    '/ai-agents/:agentId/threads/:threadId',
    async ({ params, chatAgent, body, user }) => {
      await renameThread(chatAgent, requireUser(user).id, params.threadId, body.title);
      return noContent();
    },
    {
      params: homeThreadParams,
      body: renameThreadBody,
      homeChat: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Rename a chat thread outside a project' },
    },
  )

  .delete(
    '/ai-agents/:agentId/threads/:threadId',
    async ({ params, chatAgent, user }) => {
      await deleteThread(chatAgent, requireUser(user).id, params.threadId);
      return noContent();
    },
    {
      params: homeThreadParams,
      homeChat: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete a chat thread outside a project' },
    },
  );
