import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { accessErrors, commonErrors } from '#shared/responses';
import { workspaceParams } from '#modules/workspaces/model';
import {
  FavoriteEntryResponse,
  FavoriteFolderResponse,
  favoriteFolderBody,
  favoriteFolderParams,
  favoriteLayoutBody,
} from './model';
import {
  clearFavorites,
  createFavoriteFolder,
  deleteFavoriteFolder,
  listFavorites,
  renameFavoriteFolder,
  setFavoriteLayout,
} from './service';

// The caller's own favorites. Each kind is added and removed on its own route, such as
// PUT /issues/:issueId/favorite; these arrange the list.
export const favoriteRoutes = new Elysia({ name: 'favorites', detail: { tags: ['Favorites'] } })
  .use(authContext)
  .get(
    '/workspaces/:workspaceId/favorites',
    async ({ params, user, request }) =>
      listFavorites(params.workspaceId, requireUser(user).id, request.headers),
    {
      params: workspaceParams,
      response: { 200: t.Array(FavoriteEntryResponse), ...accessErrors },
      detail: {
        summary: 'List favorites',
        description:
          'Your favorites in a workspace, in your own order: issues, boards, initiatives, saved ' +
          'views, Docs pages and the kinds an extension adds (`extension`), and the folders ' +
          'that hold some of them. A favorite you cannot open now is left out until you can again.',
      },
    },
  )

  .delete(
    '/workspaces/:workspaceId/favorites',
    async ({ params, user }) => {
      await clearFavorites(params.workspaceId, requireUser(user).id);
      return noContent();
    },
    {
      params: workspaceParams,
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Clear favorites',
        description:
          'Remove all your favorites and folders in a workspace, those you cannot open now too. ' +
          'The issues, boards and other objects they mark stay.',
      },
    },
  )

  .put(
    '/workspaces/:workspaceId/favorites/layout',
    async ({ params, user, body, request }) => {
      const userId = requireUser(user).id;
      await setFavoriteLayout(params.workspaceId, userId, body.entries);
      return listFavorites(params.workspaceId, userId, request.headers);
    },
    {
      params: workspaceParams,
      body: favoriteLayoutBody,
      response: { 200: t.Array(FavoriteEntryResponse), ...commonErrors },
      detail: {
        summary: 'Arrange favorites',
        description:
          'Set the order of your favorites and what each folder holds, and return the list. ' +
          'What the entries leave out keeps its folder and its order, after the listed ones. ' +
          'An id that is not one of your favorites or folders in the workspace is skipped.',
      },
    },
  )

  .post(
    '/workspaces/:workspaceId/favorites/folders',
    async ({ params, user, body, set }) => {
      const folder = await createFavoriteFolder(
        params.workspaceId,
        requireUser(user).id,
        body.name,
      );
      set.status = 201;
      return folder;
    },
    {
      params: workspaceParams,
      body: favoriteFolderBody,
      response: { 201: FavoriteFolderResponse, ...commonErrors },
      detail: {
        summary: 'Create a favorites folder',
        description: 'Add a folder to your favorites in a workspace. It goes first in the list.',
      },
    },
  )

  .patch(
    '/favorites/folders/:folderId',
    async ({ params, user, body }) =>
      renameFavoriteFolder(params.folderId, requireUser(user).id, body.name),
    {
      params: favoriteFolderParams,
      body: favoriteFolderBody,
      response: { 200: FavoriteFolderResponse, ...commonErrors },
      detail: { summary: 'Rename a favorites folder', description: 'Rename one of your folders.' },
    },
  )

  .delete(
    '/favorites/folders/:folderId',
    async ({ params, user }) => {
      await deleteFavoriteFolder(params.folderId, requireUser(user).id);
      return noContent();
    },
    {
      params: favoriteFolderParams,
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Delete a favorites folder',
        description:
          'Delete one of your folders. Its favorites stay: they take its place in the list.',
      },
    },
  );
