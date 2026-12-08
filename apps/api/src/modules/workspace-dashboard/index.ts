import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { accessErrors } from '#shared/responses';
import { workspaceParams } from '#modules/workspaces/model';
import { WorkspaceDashboardResponse } from './model';
import { DASHBOARD_DAYS, getWorkspaceDashboard } from './service';

export const workspaceDashboardRoutes = new Elysia({
  name: 'workspace-dashboard',
  detail: { tags: ['Workspaces'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/workspaces/:workspaceId/dashboard',
    ({ standing }) => {
      if (!editionOn()) throw new HttpError(404, 'Not found');
      return getWorkspaceDashboard(standing.workspaceId);
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 200: WorkspaceDashboardResponse, ...accessErrors },
      detail: {
        summary: 'Get the workspace dashboard',
        description:
          `What happens across the teams and projects of a workspace you manage: totals, and ` +
          `agent runs, time logged and issue changes over the last ${DASHBOARD_DAYS} days.`,
      },
    },
  );
