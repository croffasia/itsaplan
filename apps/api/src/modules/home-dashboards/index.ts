import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors } from '#shared/responses';
import {
  assertManagesShared,
  assertSourcesChange,
  sourcesWorkspace,
} from '#modules/boards/sources';
import {
  HomeDashboardResponse,
  createHomeDashboardBody,
  homeDashboardParams,
  updateHomeDashboardBody,
} from './model';
import {
  createHomeDashboard,
  deleteHomeDashboard,
  getHomeDashboard,
  listHomeDashboards,
  readHomeDashboard,
  updateHomeDashboard,
  type HomeDashboardRow,
} from './service';

// Dashboards over several projects of a workspace, listed under Home. Who sees and changes
// one follows a board (modules/boards/sources). The figures come from modules/analytics/home.

async function managedDashboard(dashboardId: number, userId: string): Promise<HomeDashboardRow> {
  const dashboard = await getHomeDashboard(dashboardId, userId);
  if (!dashboard) throw new HttpError(404, 'Dashboard not found');
  if (!dashboard.isPrivate) await assertManagesShared('dashboard', dashboard.workspaceId, userId);
  return dashboard;
}

async function written(dashboardId: number, userId: string): Promise<HomeDashboardRow> {
  const dashboard = await readHomeDashboard(dashboardId, userId);
  if (!dashboard) throw new HttpError(404, 'Dashboard not found');
  return dashboard;
}

export const homeDashboardRoutes = new Elysia({
  name: 'home-dashboards',
  detail: { tags: ['Home dashboards'] },
})
  .use(authContext)
  .get('/home-dashboards', async ({ user }) => listHomeDashboards(requireUser(user).id), {
    response: { 200: t.Array(HomeDashboardResponse), ...accessErrors },
    detail: {
      summary: 'List the dashboards under Home',
      description:
        "The dashboards you see: your private ones and the workspace's shared ones that hold a " +
        'project whose dashboards you read.',
    },
  })

  .post(
    '/home-dashboards',
    async ({ body, set, user }) => {
      const userId = requireUser(user).id;
      const { isPrivate, ...input } = body;
      const workspaceId = await sourcesWorkspace('dashboard', userId, input);
      if (!isPrivate) await assertManagesShared('dashboard', workspaceId, userId);
      const id = await createHomeDashboard({
        ...input,
        workspaceId,
        ownerUserId: isPrivate ? userId : null,
      });
      set.status = 201;
      return written(id, userId);
    },
    {
      body: createHomeDashboardBody,
      response: { 201: HomeDashboardResponse, ...commonErrors },
      detail: {
        summary: 'Create a dashboard under Home',
        description:
          'Create a dashboard that counts several projects of one workspace. Anyone makes a ' +
          'private dashboard; a shared one takes an owner or admin of the workspace.',
      },
    },
  )

  .patch(
    '/home-dashboards/:dashboardId',
    async ({ params, body, user }) => {
      const userId = requireUser(user).id;
      const dashboard = await managedDashboard(params.dashboardId, userId);
      await assertSourcesChange('dashboard', userId, dashboard, body);
      if (body.isPrivate === false && dashboard.isPrivate) {
        await assertManagesShared('dashboard', dashboard.workspaceId, userId);
      }
      await updateHomeDashboard(dashboard.id, body, userId);
      return written(dashboard.id, userId);
    },
    {
      params: homeDashboardParams,
      body: updateHomeDashboardBody,
      response: { 200: HomeDashboardResponse, ...commonErrors },
      detail: {
        summary: 'Update a dashboard under Home',
        description:
          'Its owner changes a private dashboard, an owner or admin of the workspace a shared ' +
          'one. A dashboard made private becomes the caller’s.',
      },
    },
  )

  .delete(
    '/home-dashboards/:dashboardId',
    async ({ params, user }) => {
      const dashboard = await managedDashboard(params.dashboardId, requireUser(user).id);
      await deleteHomeDashboard(dashboard.id);
      return noContent();
    },
    {
      params: homeDashboardParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete a dashboard under Home',
        description: 'Permanently delete a dashboard.',
      },
    },
  );
