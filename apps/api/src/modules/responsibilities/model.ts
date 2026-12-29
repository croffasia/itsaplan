import { t } from 'elysia';
import { memberScope } from '#modules/custom-fields/model';

const id = t.Numeric({ minimum: 1, maximum: 2147483647, multipleOf: 1 });
export const matrixParams = t.Object({ workspaceId: id });
export const matrixQuery = t.Object({
  projectId: t.Optional(id),
  after: t.Optional(id),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 500, multipleOf: 1 })),
});

const fieldId = t.Nullable(t.Integer({ minimum: 1, maximum: 2147483647 }));
export const responsibilityConfig = t.Object({
  enabled: t.Boolean(),
  framework: t.Union([t.Literal('RACI'), t.Literal('ROCI')]),
  responsible: fieldId,
  owner: fieldId,
  consulted: fieldId,
  informed: fieldId,
});

export const responsibilityUpdate = t.Object({
  ...responsibilityConfig.properties,
  previous: t.Optional(responsibilityConfig),
});

const field = t.Object({
  id: t.Number(),
  name: t.String(),
  fieldType: t.Union([t.Literal('member'), t.Literal('multi_member')]),
  memberScope,
});

const member = t.Object({ id: t.String(), name: t.String(), isAgent: t.Boolean() });

const role = t.Union([
  t.Literal('responsible'),
  t.Literal('owner'),
  t.Literal('consulted'),
  t.Literal('informed'),
]);

export const matrixEdit = t.Object({
  role,
  previous: t.Array(t.String()),
});
export type MatrixEdit = typeof matrixEdit.static;

const issue = t.Object({
  id: t.Number(),
  identifier: t.String(),
  sequenceNumber: t.Number(),
  unavailable: t.Array(role),
  title: t.String(),
  status: t.String(),
  parentId: t.Nullable(t.Number()),
  initiative: t.Nullable(t.Object({ id: t.Number(), title: t.String() })),
  responsible: t.Array(t.String()),
  owner: t.Array(t.String()),
  consulted: t.Array(t.String()),
  informed: t.Array(t.String()),
});

const project = t.Object({
  id: t.Number(),
  ref: t.String(),
  name: t.String(),
  canConfigure: t.Boolean(),
  canEdit: t.Boolean(),
  canReadInitiatives: t.Boolean(),
  config: responsibilityConfig,
  fields: t.Array(field),
  members: t.Array(member),
  issues: t.Array(issue),
});

export const MatrixResponse = t.Object({
  projects: t.Array(project),
  nextCursor: t.Nullable(t.Number()),
});

export type Config = typeof responsibilityConfig.static;
export type MatrixProject = typeof project.static;
