import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors } from '#shared/responses';
import { workspaceParams } from '#modules/workspaces/model';
import { AgentBudgetsBody, AgentBudgetsResponse } from './model';
import { forgetSpent, getBudgetView, setBudgets } from './service';

function assertEdition(): void {
  if (!editionOn()) throw new HttpError(404, 'Not found');
}

// A workspace's managers read its budgets; its owner sets them.
export const agentBudgetRoutes = new Elysia({
  name: 'agent-budgets',
  detail: { tags: ['Workspaces'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/workspaces/:workspaceId/agent-budgets',
    ({ standing }) => {
      assertEdition();
      return getBudgetView(standing.workspaceId);
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 200: AgentBudgetsResponse, ...accessErrors },
      detail: {
        summary: 'Get the AI budgets of a workspace',
        description:
          "The month's limits on what the workspace's internal agents spend on models, for " +
          'the whole workspace and its teams, projects and people, with what each has spent.',
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/agent-budgets',
    async ({ standing, body }) => {
      assertEdition();
      await setBudgets(standing.workspaceId, body);
      forgetSpent();
      return getBudgetView(standing.workspaceId);
    },
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: AgentBudgetsBody,
      response: { 200: AgentBudgetsResponse, ...commonErrors },
      detail: {
        summary: 'Set the AI budgets of a workspace',
        description:
          'Replaces every limit. A run, chat answer or API task of an internal agent that a ' +
          'spent limit covers is refused until the month turns or the limit is raised.',
      },
    },
  );
