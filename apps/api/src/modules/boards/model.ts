import { t } from 'elysia';

export const boardParams = t.Object({ boardId: t.Numeric() });

export const createBoardBody = t.Object({
  name: t.String({ minLength: 1 }),
  icon: t.Optional(t.Nullable(t.String())),
  filters: t.Optional(t.Any()),
  display: t.Optional(t.Any()),
  teamIds: t.Array(t.Integer(), {
    description: 'Teams whose projects the board holds, the ones created later too.',
  }),
  projectIds: t.Array(t.Integer(), { description: 'Projects the board holds one by one.' }),
  isPrivate: t.Optional(
    t.Boolean({
      description:
        'Seen only by you. Sharing a board, or making a shared one private, takes an owner or ' +
        'admin of the workspace; a board made private becomes theirs. Default false.',
    }),
  ),
});

export const updateBoardBody = t.Partial(createBoardBody);

export const BoardResponse = t.Object({
  id: t.Number(),
  workspaceId: t.Number(),
  name: t.String(),
  icon: t.Nullable(t.String()),
  filters: t.Any(),
  display: t.Any(),
  isPrivate: t.Boolean(),
  teamIds: t.Array(t.Number()),
  projectIds: t.Array(t.Number()),
  // Whether the board is among the caller's favorites.
  favorite: t.Boolean(),
  createdAt: t.String(),
});
