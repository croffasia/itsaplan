import { Elysia } from 'elysia';
import { assertPermission, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { guards, requiresPermission } from '#shared/guards';
import { commonErrors, errors } from '#shared/responses';
import {
  MatrixResponse,
  matrixParams,
  matrixQuery,
  responsibilityConfig,
  responsibilityUpdate,
} from './model';
import { readMatrix, saveConfig } from './service';

export const responsibilityRoutes = new Elysia({
  name: 'responsibilities',
  detail: { tags: ['Responsibilities'] },
})
  .use(authContext)
  .use(guards)
  .get(
    '/workspaces/:workspaceId/responsibilities',
    ({ params, query, user, request }) =>
      readMatrix(params.workspaceId, requireUser(user).id, request.headers, query),
    {
      params: matrixParams,
      query: matrixQuery,
      response: { 200: MatrixResponse, ...commonErrors },
      detail: {
        summary: 'Read responsibilities across projects',
        description:
          'Projects where you can read work items. Pass nextCursor as after for the next page of issues.',
        ...requiresPermission(['work_items', 'read']),
      },
    },
  )
  .put(
    '/projects/:projectKey/responsibilities',
    async ({ project, user, body }) => {
      await assertPermission(project.id, user, 'work_items', 'read');
      const { previous, ...config } = body;
      return saveConfig(project.id, config, previous);
    },
    {
      permission: ['custom_fields', 'edit'],
      body: responsibilityUpdate,
      response: { 200: responsibilityConfig, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Configure project responsibilities',
        description:
          'Map roles to project-wide member fields. Only a single-member field can hold the owner. Pass the previous configuration to reject concurrent edits.',
      },
    },
  );
