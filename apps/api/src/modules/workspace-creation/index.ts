import { Elysia } from 'elysia';
import { requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { HttpError } from '#shared/lib';
import { commonErrors, errors } from '#shared/responses';
import { WorkspaceResponse } from '#modules/workspaces/model';
import { createOwnWorkspace, getWorkspace } from '#modules/workspaces/service';
import { createWorkspaceBody } from './model';

// The edition's route on the core's createOwnWorkspace. Without EDITION=pro the core has no
// such route, so it answers 404. How many workspaces one person may own is
// getOwnedWorkspaceLimit's.
export const workspaceCreationRoutes = new Elysia({
  name: 'workspace-creation',
  detail: { tags: ['Workspaces'] },
})
  .use(authContext)

  .post(
    '/workspaces',
    async ({ body, user, set }) => {
      if (!editionOn()) throw new HttpError(404, 'Not found');
      const name = body.name.trim();
      if (!name) throw new HttpError(400, 'Workspace name is required');
      const id = await createOwnWorkspace(requireUser(user), name);
      set.status = 201;
      return getWorkspace(id, 'owner');
    },
    {
      body: createWorkspaceBody,
      response: { 201: WorkspaceResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Create a workspace',
        description:
          'Create a workspace you own. Refused while the instance keeps workspaces to its ' +
          'owner, or when you already own as many as one person may.',
      },
    },
  );
