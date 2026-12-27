import { Elysia, t } from 'elysia';
import { guards } from '#shared/guards';
import { authContext } from '#shared/auth-context';
import { noContent } from '#shared/http';
import { commonErrors, accessErrors, errors } from '#shared/responses';
import { teamParams } from '#modules/teams/model';
import { workspaceParams } from '#modules/workspaces/model';
import {
  MoveTeamSettingsBody,
  NotificationSettingsBody,
  TeamNotificationSettingsResponse,
  WorkspaceNotificationSettingsResponse,
} from './model';
import {
  getTeamNotificationSettings,
  getWorkspaceNotificationSettings,
  moveTeamNotificationSettings,
  removeTeamNotificationSettings,
  setTeamNotificationSettings,
  setWorkspaceNotificationSettings,
} from './service';

// The email provider and Telegram bot of a workspace, and of a team that still has its own.
// They carry secrets (SMTP password, Resend key, bot token), so only the owner reads or
// changes them, through the session UI and not as MCP tools. A member's own delivery
// preferences live in notification-preferences.
export const notificationSettingsRoutes = new Elysia({
  name: 'notification-settings',
  detail: { tags: ['Settings'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/workspaces/:workspaceId/notification-settings',
    ({ standing }) => getWorkspaceNotificationSettings(standing.workspaceId),
    {
      workspaceOwner: true,
      params: workspaceParams,
      response: { 200: WorkspaceNotificationSettingsResponse, ...accessErrors },
      detail: {
        summary: 'Get workspace notification settings',
        description:
          'The email provider and Telegram bot the workspace sends notifications through (secrets redacted), and the teams that still use their own.',
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/notification-settings',
    ({ standing, body }) => setWorkspaceNotificationSettings(standing.workspaceId, body),
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: NotificationSettingsBody,
      response: { 200: WorkspaceNotificationSettingsResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update workspace notification settings',
        description:
          'Update the email provider and Telegram bot of the workspace. A new bot token is verified with Telegram before it is stored.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/notification-settings/move',
    ({ standing, body }) => moveTeamNotificationSettings(standing.workspaceId, body.teamId),
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: MoveTeamSettingsBody,
      response: {
        200: WorkspaceNotificationSettingsResponse,
        ...commonErrors,
        ...errors(409),
      },
      detail: {
        summary: "Move a team's notification settings to the workspace",
        description:
          "Makes a team's own notification settings those of the workspace, while the workspace has saved none.",
      },
    },
  )

  .get(
    '/teams/:teamId/notification-settings',
    ({ membership }) => getTeamNotificationSettings(membership.teamId),
    {
      teamOwner: true,
      params: teamParams,
      response: { 200: TeamNotificationSettingsResponse, ...accessErrors },
      detail: {
        summary: 'Get team notification settings',
        description:
          "Get a team's own notification settings (secrets redacted). 404 when the team uses those of its workspace.",
      },
    },
  )

  .put(
    '/teams/:teamId/notification-settings',
    ({ membership, body }) => setTeamNotificationSettings(membership.teamId, body),
    {
      teamOwner: true,
      params: teamParams,
      body: NotificationSettingsBody,
      response: { 200: TeamNotificationSettingsResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update team notification settings',
        description:
          "Update a team's own notification settings. 404 when the team uses those of its workspace.",
      },
    },
  )

  .delete(
    '/teams/:teamId/notification-settings',
    async ({ membership }) => {
      await removeTeamNotificationSettings(membership.teamId);
      return noContent();
    },
    {
      teamOwner: true,
      params: teamParams,
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Remove team notification settings',
        description: "Removes a team's own notification settings, so it uses its workspace's.",
      },
    },
  );
