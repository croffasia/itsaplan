import { t } from 'elysia';

const title = t.String();
const icon = t.Nullable(t.String());

// What a favorite marks, with what the list shows and links to. A project's page is named by its
// ref, "<teamRef>.<key>"; a team's Docs page by the team's ref.
const FavoriteTarget = t.Union([
  t.Object({
    kind: t.Literal('issue'),
    id: t.Number(),
    title,
    identifier: t.String(),
    sequenceNumber: t.Number(),
    projectRef: t.String(),
    stateType: t.String(),
    color: t.String(),
    archived: t.Boolean(),
  }),
  t.Object({ kind: t.Literal('board'), id: t.Number(), title, icon }),
  t.Object({ kind: t.Literal('initiative'), id: t.Number(), title }),
  t.Object({ kind: t.Literal('view'), id: t.Number(), title, icon, projectRef: t.String() }),
  t.Object({
    kind: t.Literal('document'),
    id: t.Number(),
    title,
    icon,
    projectRef: t.Nullable(t.String()),
    teamRef: t.Nullable(t.String()),
  }),
  // An object of a kind an extension of the api adds, named by that kind.
  t.Object({
    kind: t.Literal('extension'),
    extensionKind: t.String(),
    id: t.Number(),
    title,
    projectRef: t.Nullable(t.String()),
  }),
]);

const FavoriteItem = t.Object({ id: t.Number(), target: FavoriteTarget });

export const FavoriteEntryResponse = t.Union([
  t.Object({ type: t.Literal('favorite'), id: t.Number(), target: FavoriteTarget }),
  t.Object({
    type: t.Literal('folder'),
    id: t.Number(),
    name: t.String(),
    favorites: t.Array(FavoriteItem),
  }),
]);

export const FavoriteFolderResponse = t.Object({ id: t.Number(), name: t.String() });

export const favoriteLayoutBody = t.Object({
  entries: t.Array(
    t.Union([
      t.Object({ type: t.Literal('favorite'), id: t.Integer() }),
      t.Object({ type: t.Literal('folder'), id: t.Integer(), favoriteIds: t.Array(t.Integer()) }),
    ]),
    {
      description:
        'The list from the top: favorites outside folders and folders, each folder with the ' +
        'ids of its favorites in order.',
    },
  ),
});

export const favoriteFolderBody = t.Object({ name: t.String({ minLength: 1, maxLength: 100 }) });

export const favoriteFolderParams = t.Object({ folderId: t.Numeric() });
