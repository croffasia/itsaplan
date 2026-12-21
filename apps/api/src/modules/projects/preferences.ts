import { Elysia } from 'elysia';
import { db } from '@repo/db';
import { projectPreference } from '@repo/db/schema';
import { mcpTool } from '#mcp/generate';
import { requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { commonErrors } from '#shared/responses';
import { ProjectPreferencesResponse, updateProjectPreferencesBody } from './model';

export async function updateProjectPreferences(
  projectId: number,
  userId: string,
  preferences: typeof updateProjectPreferencesBody.static,
) {
  const [updated] = await db
    .insert(projectPreference)
    .values({ projectId, userId, ...preferences })
    .onConflictDoUpdate({
      target: [projectPreference.projectId, projectPreference.userId],
      set: preferences,
    })
    .returning({ isFavorite: projectPreference.isFavorite, isHidden: projectPreference.isHidden });
  return updated!;
}

export const projectPreferences = new Elysia({
  name: 'project-preferences',
  detail: { tags: ['Projects'] },
})
  .use(authContext)
  .use(guards)
  .patch(
    '/projects/:projectKey/preferences',
    ({ project, user, body }) => updateProjectPreferences(project.id, requireUser(user).id, body),
    {
      body: updateProjectPreferencesBody,
      projectMember: true,
      response: { 200: ProjectPreferencesResponse, ...commonErrors },
      detail: {
        summary: 'Update your project preferences',
        description:
          'Set isFavorite or isHidden on a project, for you only. A hidden project stays ' +
          'accessible and stays in list_projects. Send at ' +
          'least one field. Omitted fields do not change.',
        ...mcpTool('update_project_preferences'),
      },
    },
  );
