import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { PERMISSION_ACTIONS, PermissionMatrixSchema } from '#shared/permissions';

export const teamParams = t.Object({ teamId: t.Numeric() });

export const roleParams = t.Object({ teamId: t.Numeric(), roleId: t.Numeric() });

// The role everything on the deleted one is moved to. Required when the role is in
// use, ignored otherwise.
export const deleteRoleQuery = t.Object({ targetRoleId: t.Optional(t.Numeric()) });

// Permission matrix carried on create/update. Kept loose (a jsonb blob) and
// sanitized by normalizePermissions in the service: unknown keys are dropped,
// values coerced to booleans, missing entries defaulted to false.
const permissions = t.Any({
  description:
    'Permission matrix: resource to action to boolean. Granting an action requires every ' +
    `supported one before it in the order ${PERMISSION_ACTIONS.join(', ')}. ` +
    'Granting anything on a resource the permission catalog marks needsWorkItems requires ' +
    'reading work_items.',
});

export const createRoleBody = t.Object({
  name: t.String({ minLength: 1 }),
  permissions,
});

export const updateRoleBody = t.Object({
  name: t.Optional(t.String({ minLength: 1 })),
  permissions: t.Optional(permissions),
});

// A role DTO (RoleRow from the service).
export const RoleResponse = t.Object({
  id: t.Number(),
  name: t.String(),
  isDefault: t.Boolean(),
  system: t.Boolean({
    description: 'A system role: every team assigns it, only god mode edits it.',
  }),
  permissions: PermissionMatrixSchema,
  createdAt: t.String(),
});

export const roleListQuery = t.Object({
  search: t.Optional(t.String({ description: 'Matches the name.' })),
  ...pageQueryFields,
});

export const RolePageResponse = pageResponse(RoleResponse);

export const RoleUsageResponse = t.Object({
  members: t.Number(),
  agents: t.Number(),
  invites: t.Number(),
  groups: t.Number(),
});

export const PermissionCatalogResponse = t.Object({
  // `actions` is the full action set in granting order, which is also the order a
  // matrix renders its columns; each resource names the subset it supports.
  resources: t.Array(
    t.Object({
      key: t.String(),
      actions: t.Array(t.String()),
      needsWorkItems: t.Boolean({
        description: 'A role is saved with it only when it reads work_items.',
      }),
      fromWorkItems: t.Optional(
        t.Record(t.String(), t.String(), {
          description:
            'A role that holds nothing of it yet holds each of these actions together with the ' +
            'work_items action named here.',
        }),
      ),
      after: t.Optional(
        t.String({ description: 'For a resource a build adds: the one it is listed right after.' }),
      ),
      before: t.Optional(
        t.String({
          description: 'For a resource a build adds: the one it is listed right before.',
        }),
      ),
      from: t.Optional(
        t.String({
          description:
            'For a resource a build adds: a role that holds nothing of it yet holds what it ' +
            'holds of this resource.',
        }),
      ),
      grants: t.Optional(
        t.Array(t.String(), {
          description:
            'For a resource a build adds: the actions a role that holds nothing of it yet holds.',
        }),
      ),
    }),
  ),
  actions: t.Array(t.String()),
});
