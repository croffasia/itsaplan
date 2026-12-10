import { Elysia, t } from 'elysia';
import { requireGod } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { guards } from '#shared/guards';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { workspaceParams } from '#modules/workspaces/model';
import { agentBotList, dropWorkspaceBots, syncWorkspaceAgents } from './agent-bots';
import {
  InstanceMattermostResponse,
  MattermostAgentBotsResponse,
  MattermostChannelResponse,
  MattermostConnectionBody,
  WorkspaceMattermostBody,
  MattermostLinkBody,
  MattermostLinkPatch,
  MattermostLinkResponse,
  MattermostSettingsResponse,
  mattermostLinkParams,
} from './model';
import {
  createMattermostLink,
  deleteInstanceMattermost,
  deleteMattermostConnection,
  deleteMattermostLink,
  getInstanceMattermost,
  getMattermostSettings,
  listMattermostChannels,
  setInstanceMattermost,
  setMattermostConnection,
  updateMattermostLink,
} from './service';

function assertEdition(): void {
  if (!editionOn()) throw new HttpError(404, 'Not found');
}

// A workspace's Mattermost server and the channels its projects post to. The managers read
// and change the links; only the owner sets the server and its token. God mode sets the
// server a workspace without one posts through.
export const mattermostRoutes = new Elysia({
  name: 'mattermost',
  detail: { tags: ['Mattermost'] },
})
  .use(authContext)
  .use(guards)

  .get(
    '/workspaces/:workspaceId/mattermost',
    ({ standing }) => {
      assertEdition();
      return getMattermostSettings(standing.workspaceId);
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 200: MattermostSettingsResponse, ...accessErrors },
      detail: {
        summary: 'Get the Mattermost connection of a workspace',
        description: 'The server, its bot and the channels the projects post to. No token.',
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/mattermost',
    async ({ standing, body }) => {
      assertEdition();
      const settings = await setMattermostConnection(standing.workspaceId, body);
      await dropWorkspaceBots(standing.workspaceId, settings.connection!.serverUrl);
      await syncWorkspaceAgents(standing.workspaceId);
      return settings;
    },
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: WorkspaceMattermostBody,
      response: { 200: MattermostSettingsResponse, ...commonErrors },
      detail: {
        summary: 'Connect a Mattermost server',
        description:
          "Checks a bot account's access token against the server and stores it encrypted. A " +
          'new server removes the channel links of the old one.',
      },
    },
  )

  .delete(
    '/workspaces/:workspaceId/mattermost',
    async ({ standing }) => {
      assertEdition();
      await dropWorkspaceBots(standing.workspaceId);
      await deleteMattermostConnection(standing.workspaceId);
      return noContent();
    },
    {
      workspaceOwner: true,
      params: workspaceParams,
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Disconnect the Mattermost server',
        description: 'Deletes the token and every channel link.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/mattermost/agents',
    async ({ standing }) => {
      assertEdition();
      return { bots: await agentBotList(standing.workspaceId), failed: [] };
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 200: MattermostAgentBotsResponse, ...accessErrors },
      detail: {
        summary: 'List the Mattermost bots of the agents',
        description: 'Each internal agent of the workspace with the username of its bot.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/mattermost/agents/sync',
    async ({ standing }) => {
      assertEdition();
      const failed = await syncWorkspaceAgents(standing.workspaceId);
      return { bots: await agentBotList(standing.workspaceId), failed };
    },
    {
      workspaceOwner: true,
      params: workspaceParams,
      response: { 200: MattermostAgentBotsResponse, ...commonErrors },
      detail: {
        summary: 'Make the Mattermost bots of the agents',
        description:
          'Makes a bot for each agent that has none and renames the others to their agent. ' +
          'Needs the create_bot and create_user_access_token permissions on the server.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/mattermost/channels',
    ({ standing }) => {
      assertEdition();
      return listMattermostChannels(standing.workspaceId);
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 200: t.Array(MattermostChannelResponse), ...commonErrors, ...errors(409) },
      detail: {
        summary: 'List the Mattermost channels of the bot',
        description: 'The open and private channels the bot is a member of.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/mattermost/links',
    ({ standing, body, set }) => {
      assertEdition();
      set.status = 201;
      return createMattermostLink(standing.workspaceId, body);
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      body: MattermostLinkBody,
      response: { 201: MattermostLinkResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Link a project to a Mattermost channel',
        description: 'The channel is sent the chosen events of the project.',
      },
    },
  )

  .patch(
    '/workspaces/:workspaceId/mattermost/links/:linkId',
    ({ standing, params, body }) => {
      assertEdition();
      return updateMattermostLink(standing.workspaceId, params.linkId, body.events);
    },
    {
      workspaceManager: true,
      params: mattermostLinkParams,
      body: MattermostLinkPatch,
      response: { 200: MattermostLinkResponse, ...commonErrors },
      detail: { summary: 'Change the events of a channel link' },
    },
  )

  .delete(
    '/workspaces/:workspaceId/mattermost/links/:linkId',
    async ({ standing, params }) => {
      assertEdition();
      await deleteMattermostLink(standing.workspaceId, params.linkId);
      return noContent();
    },
    {
      workspaceManager: true,
      params: mattermostLinkParams,
      response: { 204: t.Void(), ...accessErrors },
      detail: { summary: 'Remove a channel link' },
    },
  )

  .get(
    '/god/mattermost',
    ({ user }) => {
      assertEdition();
      requireGod(user);
      return getInstanceMattermost();
    },
    {
      response: { 200: InstanceMattermostResponse, ...accessErrors },
      detail: {
        summary: 'Get the instance Mattermost server',
        description: 'The server and bot every workspace without its own posts through. No token.',
      },
    },
  )

  .put(
    '/god/mattermost',
    ({ user, body }) => {
      assertEdition();
      requireGod(user);
      return setInstanceMattermost(body);
    },
    {
      body: MattermostConnectionBody,
      response: { 200: InstanceMattermostResponse, ...commonErrors },
      detail: {
        summary: 'Set the instance Mattermost server',
        description:
          "Checks a bot account's access token and stores it encrypted. A new server removes the " +
          'channel links of the workspaces that post through the old one.',
      },
    },
  )

  .delete(
    '/god/mattermost',
    async ({ user }) => {
      assertEdition();
      requireGod(user);
      await deleteInstanceMattermost();
      return noContent();
    },
    {
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Remove the instance Mattermost server',
        description: 'Deletes the token and the channel links of the workspaces that used it.',
      },
    },
  );
