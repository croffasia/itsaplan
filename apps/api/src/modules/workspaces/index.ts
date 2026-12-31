import { Elysia, t } from 'elysia';
import { getScimSettings, rotateScimToken, setScimSettings } from '@repo/auth';
import { requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { paginate } from '#shared/pagination';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { addWorkspaceMemberToTeam } from '#modules/teams/service';
import { SCIM_BASE_URL } from '#modules/scim/resource';
import { AvatarResponse, uploadAvatarBody } from '#modules/avatars/model';
import { WorkspaceSlackSettingsBody, WorkspaceSlackSettingsResponse } from '#modules/slack/model';
import { getWorkspaceSlackSettings, setWorkspaceSlackSettings } from '#modules/slack/service';
import {
  WorkspaceDiscordSettingsBody,
  WorkspaceDiscordSettingsResponse,
} from '#modules/discord/model';
import { getWorkspaceDiscordSettings, setWorkspaceDiscordSettings } from '#modules/discord/service';
import {
  MappableProjectListResponse,
  ScimGroupMappingsBody,
  ProvisionedGroupResponse,
  ScimSettingsBody,
  ScimSettingsResponse,
  ScimTokenResponse,
} from '#modules/scim/model';
import {
  listMappableProjects,
  listProvisionedGroups,
  reconcileWorkspaceGrants,
  setGroupMappings,
} from '#modules/scim/mappings';
import {
  WorkspaceCandidateListResponse,
  WorkspaceListResponse,
  WorkspaceManagerListResponse,
  WorkspaceMemberPageResponse,
  WorkspaceResponse,
  addManagerBody,
  addWorkspaceMemberToTeamBody,
  scimGroupParams,
  searchQuery,
  updateWorkspaceBody,
  workspaceManagerParams,
  workspaceMemberQuery,
  workspaceParams,
} from './model';
import { assertWorkspaceDeletionOn } from './deletion';
import {
  addAdmin,
  clearWorkspaceAvatar,
  deleteWorkspace,
  getWorkspace,
  listManagerCandidates,
  listManagers,
  listWorkspaceMembers,
  listWorkspaces,
  removeAdmin,
  replaceWorkspaceAvatar,
  updateWorkspace,
} from './service';

function assertDirectoryAccess(headers: Headers) {
  if (boundProjectIds(headers) || isMcpRequest(headers)) {
    throw new HttpError(403, 'Workspace membership management is unavailable to tools');
  }
}

// A workspace owns teams. Only its owner and admins manage it; everyone else sees it
// through the teams they are in. No route creates one: sign-up and sign-in make each
// person's own (@repo/auth), and an edition that lets a person own more mounts a route of its
// own. SCIM of its own is there only where a build sets SCIM up per workspace
// (setWorkspaceScim in @repo/auth): its owner sets it up, and the identity provider decides
// who has access to the workspace. The instance's is set up in god mode.
export const workspaceRoutes = new Elysia({ name: 'workspaces', detail: { tags: ['Workspaces'] } })
  .use(authContext)
  .use(guards)

  .get('/workspaces', ({ user }) => listWorkspaces(requireUser(user).id), {
    response: { 200: WorkspaceListResponse, ...errors(401) },
    detail: {
      summary: 'List workspaces',
      description: 'The workspaces you manage or hold a team in, with your standing in each.',
    },
  })

  .get(
    '/workspaces/:workspaceId',
    ({ standing }) => getWorkspace(standing.workspaceId, standing.role),
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 200: WorkspaceResponse, ...accessErrors },
      detail: { summary: 'Get a workspace', description: 'A workspace you manage.' },
    },
  )

  .patch(
    '/workspaces/:workspaceId',
    async ({ standing, body }) => {
      await updateWorkspace(standing.workspaceId, standing.role, body);
      return getWorkspace(standing.workspaceId, standing.role);
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      body: updateWorkspaceBody,
      response: { 200: WorkspaceResponse, ...errors(400, 401, 403, 404, 409) },
      detail: {
        summary: 'Update a workspace',
        description:
          'Rename or recolour a workspace you manage, or turn sharing on or off. Its slug, who ' +
          'creates teams in it, who answers its requests to join, how many of its agents run at ' +
          'once and which teams may share are set by its owner only.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/avatar',
    async ({ standing, body }) => ({
      image: await replaceWorkspaceAvatar(standing.workspaceId, body.file),
    }),
    {
      workspaceManager: true,
      params: workspaceParams,
      body: uploadAvatarBody,
      response: { 200: AvatarResponse, ...errors(400, 401, 403, 404, 413, 502) },
      detail: {
        summary: "Upload a workspace's avatar",
        description:
          'Set the image a workspace you manage shows in place of its initial: a PNG, JPEG, ' +
          'GIF, WebP or AVIF file.',
      },
    },
  )

  .delete(
    '/workspaces/:workspaceId/avatar',
    async ({ standing }) => {
      await clearWorkspaceAvatar(standing.workspaceId);
      return noContent();
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      response: { 204: t.Void(), ...accessErrors },
      detail: { summary: "Remove a workspace's avatar" },
    },
  )

  .delete(
    '/workspaces/:workspaceId',
    async ({ standing }) => {
      assertWorkspaceDeletionOn();
      await deleteWorkspace(standing.workspaceId, standing.userId);
      return noContent();
    },
    {
      workspaceOwner: true,
      params: workspaceParams,
      response: { 204: t.Void(), ...errors(401, 403, 404, 409) },
      detail: {
        summary: 'Delete a workspace',
        description:
          'Delete a workspace you own, with its teams, skills and Docs pages, private ones ' +
          'included. One with an initiative, or whose teams hold a project or an AI agent, is ' +
          'refused until those are gone.',
      },
    },
  )

  // The Slack app the workspace's notifications go through carries secrets, so only its
  // owner reads or changes it.
  .get(
    '/workspaces/:workspaceId/slack-settings',
    ({ standing }) => getWorkspaceSlackSettings(standing.workspaceId),
    {
      workspaceOwner: true,
      params: workspaceParams,
      response: { 200: WorkspaceSlackSettingsResponse, ...errors(401, 403, 404) },
      detail: {
        summary: 'Get Slack settings',
        description:
          "Whether the workspace's projects send Slack notifications, and through which app (secrets redacted).",
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/slack-settings',
    ({ standing, body }) => setWorkspaceSlackSettings(standing.workspaceId, body),
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: WorkspaceSlackSettingsBody,
      response: { 200: WorkspaceSlackSettingsResponse, ...errors(400, 401, 403, 404) },
      detail: {
        summary: 'Update Slack settings',
        description:
          'Turn Slack notifications on or off for the workspace, and send them through the instance app or one of its own. A new bot token is verified with Slack before it is stored.',
      },
    },
  )

  // The Discord application carries secrets too, so only the owner reads or changes it.
  .get(
    '/workspaces/:workspaceId/discord-settings',
    ({ standing }) => getWorkspaceDiscordSettings(standing.workspaceId),
    {
      workspaceOwner: true,
      params: workspaceParams,
      response: { 200: WorkspaceDiscordSettingsResponse, ...errors(401, 403, 404) },
      detail: {
        summary: 'Get Discord settings',
        description:
          "Whether the workspace's projects send Discord notifications, and through which application (secrets redacted).",
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/discord-settings',
    ({ standing, body }) => setWorkspaceDiscordSettings(standing.workspaceId, body),
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: WorkspaceDiscordSettingsBody,
      response: { 200: WorkspaceDiscordSettingsResponse, ...errors(400, 401, 403, 404) },
      detail: {
        summary: 'Update Discord settings',
        description:
          'Turn Discord notifications on or off for the workspace, and send them through the instance application or one of its own. A new bot token is verified with Discord before it is stored.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/members',
    ({ standing, query, request }) => {
      assertDirectoryAccess(request.headers);
      return paginate(query, (window) =>
        listWorkspaceMembers(standing, { ...window, search: query.search }),
      );
    },
    {
      workspaceManager: true,
      params: workspaceParams,
      query: workspaceMemberQuery,
      response: { 200: WorkspaceMemberPageResponse, ...commonErrors },
      detail: {
        summary: 'List workspace members',
        description:
          'Active people and their direct team memberships. Workspace owner and admins only.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/members/:userId/teams',
    async ({ standing, params, body, request }) => {
      assertDirectoryAccess(request.headers);
      await addWorkspaceMemberToTeam(standing.workspaceId, standing.userId, params.userId, body);
      return noContent();
    },
    {
      workspaceManager: true,
      params: workspaceManagerParams,
      body: addWorkspaceMemberToTeamBody,
      response: { 204: t.Void(), ...errors(400, 401, 403, 404, 409) },
      detail: {
        summary: 'Add a workspace member to a team',
        description:
          'Add an existing person as a member without an invitation. You must manage the ' +
          'workspace and run the team. Set fromTeamId to also remove them from a team you ' +
          'own and from its projects in the same transaction.',
      },
    },
  )

  .get('/workspaces/:workspaceId/managers', ({ standing }) => listManagers(standing.workspaceId), {
    workspaceManager: true,
    params: workspaceParams,
    response: { 200: WorkspaceManagerListResponse, ...accessErrors },
    detail: { summary: 'List workspace managers', description: 'The owner, then the admins.' },
  })

  .get(
    '/workspaces/:workspaceId/managers/candidates',
    ({ standing, query }) => listManagerCandidates(standing.workspaceId, query.search),
    {
      workspaceManager: true,
      params: workspaceParams,
      query: searchQuery,
      response: { 200: WorkspaceCandidateListResponse, ...accessErrors },
      detail: {
        summary: 'List workspace admin candidates',
        description:
          'Up to 20 people in a team of the workspace who do not manage it yet, by name.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/managers',
    async ({ standing, body, set }) => {
      await addAdmin(standing.workspaceId, body.userId);
      set.status = 201;
      return listManagers(standing.workspaceId);
    },
    {
      workspaceOwner: true,
      params: workspaceParams,
      body: addManagerBody,
      response: { 201: WorkspaceManagerListResponse, ...errors(400, 401, 403, 404, 409) },
      detail: {
        summary: 'Add a workspace admin',
        description: 'Make a person in a team of the workspace its admin. Owner only.',
      },
    },
  )

  .delete(
    '/workspaces/:workspaceId/managers/:userId',
    async ({ standing, params }) => {
      await removeAdmin(standing.workspaceId, params.userId);
      return noContent();
    },
    {
      workspaceOwner: true,
      params: workspaceManagerParams,
      response: { 204: t.Void(), ...errors(401, 403, 404, 409) },
      detail: {
        summary: 'Remove a workspace admin',
        description: 'Take the admin standing from a person. The owner cannot be removed.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/scim',
    async ({ standing }) => ({
      ...(await getScimSettings(standing.workspaceId)),
      baseUrl: SCIM_BASE_URL,
    }),
    {
      workspaceScim: true,
      params: workspaceParams,
      response: { 200: ScimSettingsResponse, ...errors(401, 403, 404) },
      detail: {
        summary: 'Get SCIM provisioning settings',
        description:
          'Whether SCIM provisioning is on and whether a token has been generated. ' +
          'Workspace owner only.',
      },
    },
  )

  .patch(
    '/workspaces/:workspaceId/scim',
    async ({ standing, body }) => {
      const current = await getScimSettings(standing.workspaceId);
      // Enabling it without a token would leave the endpoint answering 401 to
      // everything, which reads as a broken integration rather than a missing step.
      if (body.enabled && !current.hasToken) {
        throw new HttpError(400, 'Generate a SCIM token first');
      }
      const settings = await setScimSettings(standing.workspaceId, body);
      if (settings.enabled !== current.enabled)
        await reconcileWorkspaceGrants(standing.workspaceId);
      return { ...settings, baseUrl: SCIM_BASE_URL };
    },
    {
      workspaceScim: true,
      params: workspaceParams,
      body: ScimSettingsBody,
      response: { 200: ScimSettingsResponse, ...errors(400, 401, 403, 404) },
      detail: {
        summary: 'Update SCIM provisioning settings',
        description: 'Turn SCIM provisioning on or off. Workspace owner only.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/scim/token',
    async ({ standing }) => ({ token: await rotateScimToken(standing.workspaceId) }),
    {
      workspaceScim: true,
      params: workspaceParams,
      response: { 200: ScimTokenResponse, ...errors(401, 403, 404) },
      detail: {
        summary: 'Generate a SCIM token',
        description:
          'Generate the bearer token an identity provider sends to /scim/v2, replacing any ' +
          'previous one. The value is returned once and cannot be read back. Workspace owner only.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/scim/groups',
    ({ standing }) => listProvisionedGroups(standing.workspaceId),
    {
      workspaceScim: true,
      params: workspaceParams,
      response: { 200: t.Array(ProvisionedGroupResponse), ...errors(401, 403, 404) },
      detail: {
        summary: 'List provisioned groups',
        description:
          "The groups the workspace's identity provider has pushed, with their member counts " +
          'and the projects they grant membership in. Workspace owner only.',
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/scim/groups/:groupId/mappings',
    ({ standing, params, body }) =>
      setGroupMappings(standing.workspaceId, params.groupId, body.mappings),
    {
      workspaceScim: true,
      params: scimGroupParams,
      body: ScimGroupMappingsBody,
      response: { 200: ProvisionedGroupResponse, ...errors(400, 401, 403, 404) },
      detail: {
        summary: "Set a group's project mappings",
        description:
          'Replace the projects of the workspace a provisioned group grants membership in, ' +
          'then reconcile the membership of every project the change touched. Workspace owner only.',
      },
    },
  )

  .get(
    '/workspaces/:workspaceId/scim/projects',
    ({ standing }) => listMappableProjects(standing.workspaceId),
    {
      workspaceScim: true,
      params: workspaceParams,
      response: { 200: MappableProjectListResponse, ...errors(401, 403, 404) },
      detail: {
        summary: 'List workspace projects',
        description:
          'Every project of the workspace with the roles its team assigns, for the group ' +
          'mapping picker. Workspace owner only.',
      },
    },
  );
