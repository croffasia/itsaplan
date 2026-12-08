import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { getProjectAccess, requireUser } from '#shared/access';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { paginate } from '#shared/pagination';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { hasPermission } from '#shared/permissions';
import { cancelWorkflowRun, startWorkflowRun } from './engine';
import { isTrigger } from './graph';
import {
  createWorkflowBody,
  hookParams,
  runPageQuery,
  startWorkflowBody,
  updateWorkflowBody,
  WorkflowListResponse,
  WorkflowResponse,
  WorkflowRunDetail,
  WorkflowRunPage,
  workflowParams,
  workflowRunParams,
} from './model';
import {
  assertIssueInProject,
  createWorkflow,
  deleteWorkflow,
  findWebhookTrigger,
  getWorkflow,
  getWorkflowRun,
  listWorkflowRuns,
  listWorkflows,
  updateWorkflow,
  workflowRunInWorkflow,
} from './service';

function assertEdition(): void {
  if (!editionOn()) throw new HttpError(404, 'Not found');
}

async function canEdit(projectId: number, userId: string): Promise<boolean> {
  const access = await getProjectAccess(projectId, userId);
  return (
    access !== null &&
    (access.role === 'owner' || hasPermission(access.permissions, 'agent_schedules', 'edit'))
  );
}

async function requireWorkflow(projectId: number, workflowId: number, edit: boolean) {
  const workflow = await getWorkflow(projectId, workflowId, edit);
  if (!workflow) throw new HttpError(404, 'Workflow not found');
  return workflow;
}

const MAX_HOOK_BODY = 20_000;

// A project's agent workflows sit beside its agent schedules and take the same permissions.
export const agentWorkflowRoutes = new Elysia({
  name: 'agent-workflows',
  detail: { tags: ['Agent Workflows'] },
})
  .use(authContext)
  .use(guards)
  .get(
    '/projects/:projectKey/agent-workflows',
    ({ project }) => {
      assertEdition();
      return listWorkflows(project.id);
    },
    {
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowListResponse, ...accessErrors },
      detail: { summary: 'List agent workflows' },
    },
  )
  .post(
    '/projects/:projectKey/agent-workflows',
    async ({ project, body, user, set }) => {
      assertEdition();
      const row = await createWorkflow({
        projectId: project.id,
        name: body.name,
        graph: body.graph,
        userId: requireUser(user).id,
      });
      set.status = 201;
      return row;
    },
    {
      body: createWorkflowBody,
      permission: ['agent_schedules', 'create'],
      response: { 201: WorkflowResponse, ...commonErrors },
      detail: {
        summary: 'Create an agent workflow',
        description:
          'Create a workflow that passes work from one agent to the next, started by hand, on a ' +
          'schedule, on an issue event or from a webhook.',
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/:workflowId',
    async ({ project, params, user }) => {
      assertEdition();
      const edit = await canEdit(project.id, requireUser(user).id);
      return requireWorkflow(project.id, params.workflowId, edit);
    },
    {
      params: workflowParams,
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowResponse, ...accessErrors },
      detail: { summary: 'Get an agent workflow' },
    },
  )
  .patch(
    '/projects/:projectKey/agent-workflows/:workflowId',
    async ({ project, params, body, user }) => {
      assertEdition();
      const row = await updateWorkflow(project.id, params.workflowId, body, requireUser(user).id);
      if (!row) throw new HttpError(404, 'Workflow not found');
      return row;
    },
    {
      params: workflowParams,
      body: updateWorkflowBody,
      permission: ['agent_schedules', 'edit'],
      response: { 200: WorkflowResponse, ...commonErrors },
      detail: {
        summary: 'Update an agent workflow',
        description: "Change a workflow's name, status or graph. A running run keeps going.",
      },
    },
  )
  .delete(
    '/projects/:projectKey/agent-workflows/:workflowId',
    async ({ project, params }) => {
      assertEdition();
      if (!(await deleteWorkflow(project.id, params.workflowId))) {
        throw new HttpError(404, 'Workflow not found');
      }
      return noContent();
    },
    {
      params: workflowParams,
      permission: ['agent_schedules', 'delete'],
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete an agent workflow', description: 'Deletes its run history too.' },
    },
  )
  .post(
    '/projects/:projectKey/agent-workflows/:workflowId/runs',
    async ({ project, params, body, user, set }) => {
      assertEdition();
      const workflow = await requireWorkflow(project.id, params.workflowId, true);
      if (workflow.status !== 'active') throw new HttpError(409, 'The workflow is paused');
      const manual = workflow.graph.nodes.filter(
        (node) => isTrigger(node) && node.data.trigger === 'manual',
      );
      const trigger = body.triggerNodeId
        ? manual.find((node) => node.id === body.triggerNodeId)
        : manual[0];
      if (!trigger) throw new HttpError(400, 'The workflow has no such manual trigger');
      if (body.issueId != null) await assertIssueInProject(body.issueId, project.id);
      const runId = await startWorkflowRun({
        workflowId: workflow.id,
        triggerNodeId: trigger.id,
        input: body.input ?? '',
        issueId: body.issueId ?? null,
        startedByUserId: requireUser(user).id,
      });
      if (runId == null) throw new HttpError(400, 'The trigger leads to no step');
      set.status = 202;
      return { runId };
    },
    {
      params: workflowParams,
      body: startWorkflowBody,
      permission: ['agent_schedules', 'edit'],
      response: { 202: t.Object({ runId: t.Number() }), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Run an agent workflow now',
        description: 'Start a run through a manual trigger, with an optional issue and input.',
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/:workflowId/runs',
    async ({ project, params, query }) => {
      assertEdition();
      await requireWorkflow(project.id, params.workflowId, false);
      return paginate(query, (window) => listWorkflowRuns(params.workflowId, window));
    },
    {
      params: workflowParams,
      query: runPageQuery,
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowRunPage, ...accessErrors },
      detail: { summary: 'List the runs of an agent workflow', description: 'Newest first.' },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/:workflowId/runs/:runId',
    async ({ project, params }) => {
      assertEdition();
      await requireWorkflow(project.id, params.workflowId, false);
      const run = await getWorkflowRun(params.workflowId, params.runId, project.teamId);
      if (!run) throw new HttpError(404, 'Run not found');
      return run;
    },
    {
      params: workflowRunParams,
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowRunDetail, ...accessErrors },
      detail: {
        summary: 'Get a run of an agent workflow',
        description: 'The run with each step it reached: what it got, returned, tokens and cost.',
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-workflows/:workflowId/runs/:runId/cancel',
    async ({ project, params, user }) => {
      assertEdition();
      await requireWorkflow(project.id, params.workflowId, true);
      if (!(await workflowRunInWorkflow(params.workflowId, params.runId))) {
        throw new HttpError(404, 'Run not found');
      }
      if (!(await cancelWorkflowRun(params.runId, requireUser(user).id))) {
        throw new HttpError(409, 'The run has ended');
      }
      return noContent();
    },
    {
      params: workflowRunParams,
      permission: ['agent_schedules', 'edit'],
      response: { 204: t.Void(), ...commonErrors, ...errors(409) },
      detail: { summary: 'Stop a run of an agent workflow' },
    },
  );

// Unauthenticated, so mounted on the root app beside the git webhooks: the planner's session
// guard would answer 401. The trigger's secret token in the path is the authentication.
export const workflowHookRoutes = new Elysia({
  name: 'agent-workflow-hooks',
  detail: { tags: ['Agent Workflows'] },
}).post(
  '/workflow-hooks/:token',
  async ({ params, body, set }) => {
    assertEdition();
    const found = await findWebhookTrigger(params.token);
    if (!found) throw new HttpError(404, 'Unknown webhook');
    const text = typeof body === 'string' ? body : '';
    if (text.length > MAX_HOOK_BODY) throw new HttpError(413, 'The body is too large');
    const runId = await startWorkflowRun({
      workflowId: found.workflowId,
      triggerNodeId: found.node.id,
      input: text,
      issueId: null,
      startedByUserId: null,
    });
    if (runId == null) throw new HttpError(409, 'The workflow is paused or leads nowhere');
    set.status = 202;
    return { runId };
  },
  {
    parse: 'text',
    body: t.Optional(t.String()),
    params: hookParams,
    response: { 202: t.Object({ runId: t.Number() }), ...errors(400, 404, 409, 413) },
    detail: {
      summary: 'Start an agent workflow from a webhook',
      description:
        "Starts a run through the workflow's webhook trigger; the request body is the first " +
        "step's input.",
    },
  },
);
