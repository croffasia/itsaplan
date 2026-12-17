import { t } from 'elysia';

export const joinRequestParams = t.Object({ joinRequestId: t.Numeric() });

export const joinableWorkspacesQuery = t.Object({
  search: t.Optional(
    t.String({ maxLength: 200, description: 'Part of the name. Without it, the suggestions.' }),
  ),
});

export const JoinableWorkspaceListResponse = t.Object({
  items: t.Array(
    t.Object({
      id: t.Number(),
      name: t.String(),
      color: t.Nullable(t.String()),
      image: t.Nullable(t.String()),
      requested: t.Boolean({ description: 'Whether you already asked to join it.' }),
    }),
  ),
  total: t.Number({ description: 'Every workspace you may ask to join, listed or not.' }),
});

export const createJoinRequestsBody = t.Object({
  workspaceIds: t.Array(t.Integer({ minimum: 1 }), { minItems: 1, maxItems: 20 }),
});

export const acceptJoinRequestBody = t.Object({
  projectId: t.Integer({ minimum: 1 }),
  roleId: t.Optional(
    t.Integer({
      minimum: 1,
      description: "A role of the project's team. Default: the default role.",
    }),
  ),
});

export const FiledJoinRequestListResponse = t.Array(
  t.Object({ id: t.Number(), workspaceId: t.Number() }),
);

export const JoinRequestResponse = t.Object({
  id: t.Number(),
  status: t.Union([t.Literal('pending'), t.Literal('accepted'), t.Literal('declined')]),
  createdAt: t.String(),
  respondedAt: t.Nullable(t.String()),
  workspaceId: t.Number(),
  workspaceName: t.String(),
  workspaceSlug: t.String(),
  requester: t.Object({
    id: t.String(),
    name: t.String(),
    email: t.String(),
    image: t.Nullable(t.String()),
    emailVerified: t.Boolean(),
    createdAt: t.String(),
  }),
  respondedByName: t.Nullable(t.String()),
  respondedByImage: t.Nullable(t.String()),
  project: t.Nullable(t.Object({ id: t.Number(), key: t.String(), name: t.String() })),
  roleName: t.Nullable(t.String()),
});
