import { Elysia, t } from 'elysia';
import { mcpTool } from '#mcp/generate';
import { noContent } from '#shared/http';
import { guards } from '#shared/guards';
import { paginate } from '#shared/pagination';
import { HttpError, rethrowDuplicate } from '#shared/lib';
import {
  PERMISSION_RESOURCES,
  PERMISSION_ACTIONS,
  fromWorkItems,
  needsWorkItems,
  permissionExtension,
  resourceActions,
} from '#shared/permissions';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import {
  listRoles,
  listRolesPage,
  getRole,
  getAssignableRole,
  getRoleUsage,
  isRoleInUse,
  createRole,
  updateRole,
  deleteRole,
} from './service';
import {
  PermissionCatalogResponse,
  RolePageResponse,
  RoleResponse,
  RoleUsageResponse,
  createRoleBody,
  deleteRoleQuery,
  roleListQuery,
  roleParams,
  teamParams,
  updateRoleBody,
} from './model';

// Roles CRUD. Every project of a team assigns from one list: the system roles and the
// team's own. The team writes only its own; the system roles are god mode's. Who may
// write one is the team's own ranks, not the permission matrix: a member with
// members_manage could otherwise grant itself a more powerful role. An owner or a
// manager creates and edits; deleting stays with the owner, since a deletion moves
// every member, agent and invite on the role to another one.
export const roleRoutes = new Elysia({ name: 'roles', detail: { tags: ['Roles'] } })
  .use(guards)

  // Static; any authenticated user may read it to render a role editor.
  .get(
    '/permission-catalog',
    () => ({
      resources: PERMISSION_RESOURCES.map((key) => {
        const extension = permissionExtension(key);
        return {
          key,
          actions: [...resourceActions(key)],
          needsWorkItems: needsWorkItems(key),
          fromWorkItems: fromWorkItems(key),
          after: extension?.after,
          before: extension?.before,
          from: extension?.from,
          grants: extension?.grants && [...extension.grants],
        };
      }),
      actions: [...PERMISSION_ACTIONS],
    }),
    {
      response: { 200: PermissionCatalogResponse, ...errors(401) },
      detail: {
        summary: 'List the permission catalog',
        description:
          "List the resources and actions of a role's permission matrix. Each resource lists its " +
          'supported actions. Unlisted actions are always denied. `actions` is in granting order: ' +
          'granting an action requires every supported one before it. ai_agents is an admin ' +
          'resource: it also lets a role attach an agent ' +
          "to any team project and read an agent's API key.",
        ...mcpTool('list_permission_catalog'),
      },
    },
  )

  // One page of the roles of a team, read by any of its members.
  .get(
    '/teams/:teamId/roles',
    ({ membership, query }) =>
      paginate(query, (window) =>
        listRolesPage(membership.teamId, { search: query.search, ...window }),
      ),
    {
      params: teamParams,
      query: roleListQuery,
      teamMember: true,
      response: { 200: RolePageResponse, ...accessErrors },
      detail: {
        summary: "List a team's roles",
        description:
          "List a team's roles, one page at a time: system roles first, then custom roles, each " +
          'oldest first. Only the instance owner can edit a system role (system: true). To get ' +
          'all roles at once, use list_role_options.',
        ...mcpTool('list_roles'),
      },
    },
  )

  // The projects assign from this one list, so a member list, an add-member dialog
  // and an agent's role picker all name their options from it. The matrices come
  // along: the roles are exported to the clipboard from here as well.
  .get('/teams/:teamId/roles/options', ({ membership }) => listRoles(membership.teamId), {
    params: teamParams,
    teamMember: true,
    response: { 200: t.Array(RoleResponse), ...accessErrors },
    detail: {
      summary: "List a team's role options",
      description:
        'List every role the team can assign, system roles included, with their permission ' +
        'matrices. Use list_roles for pages.',
      ...mcpTool('list_role_options'),
    },
  })

  .post(
    '/teams/:teamId/roles',
    async ({ membership, body, set }) => {
      try {
        set.status = 201;
        return await createRole(membership.teamId, body);
      } catch (err) {
        rethrowDuplicate(err, 'role');
      }
    },
    {
      params: teamParams,
      body: createRoleBody,
      teamManager: true,
      response: { 201: RoleResponse, ...commonErrors, ...errors(409) },
      detail: { summary: 'Create a role', ...mcpTool('create_role') },
    },
  )

  .patch(
    '/teams/:teamId/roles/:roleId',
    async ({ membership, params, body }) => {
      let role;
      try {
        role = await updateRole(membership.teamId, params.roleId, body);
      } catch (err) {
        rethrowDuplicate(err, 'role');
      }
      if (!role) throw new HttpError(404, 'Role not found');
      return role;
    },
    {
      params: roleParams,
      body: updateRoleBody,
      teamManager: true,
      response: { 200: RoleResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Update a role',
        description: 'Update a role.',
        ...mcpTool('update_role'),
      },
    },
  )

  // What a role would take with it if deleted, so the caller can name where to move
  // it before asking for the deletion.
  .get(
    '/teams/:teamId/roles/:roleId/usage',
    async ({ membership, params }) => {
      const role = await getRole(membership.teamId, params.roleId);
      if (!role) throw new HttpError(404, 'Role not found');
      return getRoleUsage(params.roleId);
    },
    {
      params: roleParams,
      teamOwner: true,
      response: { 200: RoleUsageResponse, ...commonErrors },
      detail: {
        summary: 'Count what a role is assigned to',
        description:
          'Count the project members, AI agents, pending ' +
          'invites and provisioned group mappings that use a role.',
        ...mcpTool('get_role_usage'),
      },
    },
  )

  // Deletes a custom role. A role that members, agents, pending invites or provisioned
  // group mappings are on is deleted only together with targetRoleId, the role they are
  // all moved to: another of the team's roles or a system role.
  .delete(
    '/teams/:teamId/roles/:roleId',
    async ({ membership, params, query }) => {
      const role = await getRole(membership.teamId, params.roleId);
      if (!role) throw new HttpError(404, 'Role not found');

      const inUse = new HttpError(
        400,
        'This role is in use. Pass targetRoleId to move its members, agents, pending invites and group mappings to another role.',
      );
      let targetRoleId: number | null = null;
      if (isRoleInUse(await getRoleUsage(params.roleId))) {
        if (query.targetRoleId === undefined) throw inUse;
        if (query.targetRoleId === params.roleId) {
          throw new HttpError(400, 'Move to a role other than the one being deleted');
        }
        const target = await getAssignableRole(membership.teamId, query.targetRoleId);
        if (!target) throw new HttpError(404, 'Target role not found');
        targetRoleId = target.id;
      }

      if (!(await deleteRole(membership.teamId, params.roleId, targetRoleId))) throw inUse;
      return noContent();
    },
    {
      params: roleParams,
      query: deleteRoleQuery,
      teamOwner: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Delete a role',
        description:
          'Delete a custom role of the team. If the role is in use, set targetRoleId: its ' +
          'members, agents, pending invites and group mappings ' +
          'move to that role (another team role or a system role).',
        ...mcpTool('delete_role'),
      },
    },
  );
