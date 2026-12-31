import { Elysia, t } from 'elysia';
import { guards } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import type { ProjectAccess } from '#shared/workspace-roles';
import { noContent } from '#shared/http';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import {
  AccountNotificationPreferencesPatch,
  AccountNotificationPreferencesResponse,
  NotificationPreferences,
  ProjectNotificationPreferenceBody,
} from './model';
import {
  getAccountPreferences,
  getProjectPreferences,
  setProjectPreferences,
  updateAccountPreferences,
} from './service';

function assertNotifiedMember(access: ProjectAccess): void {
  if (access.via !== 'member') {
    throw new HttpError(403, 'Only a member of the project gets its notifications');
  }
}

// A user's own notification preferences: which issue events they want by email, Telegram,
// Slack, Discord and/or Web Push, as defaults for all their projects and per project. Every
// route is self-scoped to the session user, so bare project membership is enough (no admin
// gate). Notifications go to the project's member rows only, so someone who reaches the
// project through a team rank or a workspace role alone is refused here, as the account
// routes leave such a project out. The project's provider credentials are a separate,
// owner-only concern (notification-settings), and where the member is reached comes from
// their linked Telegram accounts (/telegram/accounts), their Slack accounts
// (/slack/accounts), their Discord account (/discord/account) and their browsers
// (/push/subscriptions), not from here.
export const notificationPreferenceRoutes = new Elysia({
  name: 'notification-preferences',
  detail: { tags: ['Settings'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/account/notification-preferences',
    ({ user }) => getAccountPreferences(requireUser(user).id),
    {
      response: { 200: AccountNotificationPreferencesResponse, ...errors(401) },
      detail: {
        summary: 'Get notification preferences of all projects',
        description:
          "The current user's default notification preferences, and those of every project they are a member of.",
      },
    },
  )

  .patch(
    '/account/notification-preferences',
    async ({ user, body }) => {
      await updateAccountPreferences(requireUser(user).id, body);
      return noContent();
    },
    {
      body: AccountNotificationPreferencesPatch,
      response: { 204: t.Void(), ...errors(400, 401, 403) },
      detail: {
        summary: 'Update notification preferences of several projects',
        description:
          "Replaces the current user's default notification preferences and those of the listed projects. What is left out keeps its value.",
      },
    },
  )

  .get(
    '/projects/:projectKey/notification-preferences',
    ({ project, held, user }) => {
      assertNotifiedMember(held.access);
      return getProjectPreferences(requireUser(user).id, project.id);
    },
    {
      projectMember: true,
      response: { 200: NotificationPreferences, ...accessErrors },
      detail: {
        summary: 'Get notification preferences',
        description:
          "Get the current user's notification preferences for a project: its own, or the defaults it follows. " +
          'Returns 403 to someone who is not a member of the project.',
      },
    },
  )

  .put(
    '/projects/:projectKey/notification-preferences',
    ({ project, held, user, body }) => {
      assertNotifiedMember(held.access);
      return setProjectPreferences(requireUser(user).id, project.id, body);
    },
    {
      body: ProjectNotificationPreferenceBody,
      projectMember: true,
      response: { 200: NotificationPreferences, ...commonErrors },
      detail: {
        summary: 'Update notification preferences',
        description:
          "Update the current user's notification preferences for a project, which then stops following the defaults. " +
          'Returns 403 to someone who is not a member of the project.',
      },
    },
  );
