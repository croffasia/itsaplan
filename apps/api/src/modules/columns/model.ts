import { t } from 'elysia';
import { orderedIdsField } from '#shared/reorder';

export const stateType = t.Union([
  t.Literal('backlog'),
  t.Literal('unstarted'),
  t.Literal('started'),
  t.Literal('completed'),
  t.Literal('canceled'),
]);

export const columnParams = t.Object({ projectKey: t.String(), columnId: t.Numeric() });

export const ColumnResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  name: t.String(),
  stateType: t.String(),
  color: t.String(),
  position: t.Number(),
  wipLimit: t.Union([t.Number(), t.Null()]),
  wipMode: t.String(),
  autoAssignUserId: t.Union([t.String(), t.Null()]),
});

export const ColumnListResponse = t.Array(ColumnResponse);

export const createColumnBody = t.Object({
  name: t.String({ minLength: 1 }),
  stateType,
  color: t.Optional(t.String()),
  wipLimit: t.Optional(
    t.Nullable(
      t.Integer({
        minimum: 1,
        description:
          'Max issues in the column, or null for no limit. Enforced only when wipMode is "hard".',
      }),
    ),
  ),
  wipMode: t.Optional(
    t.Union([t.Literal('soft'), t.Literal('hard')], {
      description:
        "'soft' only warns on the board. 'hard' refuses " +
        'an issue that enters a full column, with 409.',
    }),
  ),
  autoAssignUserId: t.Optional(
    t.Nullable(
      t.String({
        description:
          'Project member to assign every issue that enters ' +
          'the column, replacing its assignee. null turns it off.',
      }),
    ),
  ),
});

export const updateColumnBody = t.Partial(createColumnBody);

export const reorderColumnsBody = t.Object({
  orderedIds: orderedIdsField,
});

export const ColumnIssueCountResponse = t.Object({
  total: t.Number(),
  archived: t.Number(),
  schedules: t.Number({ description: 'Agent schedules that are deleted with the column.' }),
});

export const deleteColumnBody = t.Union([
  t.Object({ mode: t.Literal('move'), targetColumnId: t.Integer() }),
  t.Object({
    mode: t.Literal('delete'),
    issueCount: t.Optional(
      t.Integer({
        minimum: 0,
        description:
          'The issue count the caller confirmed, from the issue-count route. The delete is ' +
          'refused with 409 when the column holds a different number.',
      }),
    ),
  }),
]);
