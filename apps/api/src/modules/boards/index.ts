import { Elysia, t } from 'elysia';
import { noContent } from '#shared/http';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors } from '#shared/responses';
import { assertWorkspaceOpen } from '#shared/workspace-locks';
import { addFavorite, removeFavorite } from '#modules/favorites/service';
import { getWorkspaceRole } from '#modules/workspaces/service';
import { BoardResponse, boardParams, createBoardBody, updateBoardBody } from './model';
import {
  boardWorkspace,
  createBoard,
  deleteBoard,
  getBoard,
  listBoards,
  readBoard,
  updateBoard,
  type BoardRow,
} from './service';

// A shared board belongs to its workspace: its owner and admins make and change it. A
// private board is its owner's, and nobody else finds it.
async function assertManagesShared(workspaceId: number, userId: string) {
  if (!(await getWorkspaceRole(workspaceId, userId))) {
    throw new HttpError(403, 'Only an owner or admin of the workspace changes its shared boards');
  }
  await assertWorkspaceOpen(workspaceId);
}

async function visibleBoard(boardId: number, userId: string): Promise<BoardRow> {
  const board = await getBoard(boardId, userId);
  if (!board) throw new HttpError(404, 'Board not found');
  return board;
}

async function managedBoard(boardId: number, userId: string): Promise<BoardRow> {
  const board = await visibleBoard(boardId, userId);
  if (!board.isPrivate) await assertManagesShared(board.workspaceId, userId);
  return board;
}

async function written(boardId: number, userId: string): Promise<BoardRow> {
  const board = await readBoard(boardId, userId);
  if (!board) throw new HttpError(404, 'Board not found');
  return board;
}

export const boardRoutes = new Elysia({ name: 'boards', detail: { tags: ['Boards'] } })
  .use(authContext)
  .get('/boards', async ({ user }) => listBoards(requireUser(user).id), {
    response: { 200: t.Array(BoardResponse), ...accessErrors },
    detail: {
      summary: 'List boards',
      description:
        "The boards you see: your private ones and the workspace's shared ones that hold a " +
        'project whose work items you read.',
    },
  })

  .post(
    '/boards',
    async ({ body, set, user }) => {
      const userId = requireUser(user).id;
      const { isPrivate, ...input } = body;
      const workspaceId = await boardWorkspace(userId, input.teamIds, input.projectIds);
      if (!isPrivate) await assertManagesShared(workspaceId, userId);
      const id = await createBoard({
        ...input,
        workspaceId,
        ownerUserId: isPrivate ? userId : null,
      });
      set.status = 201;
      return written(id, userId);
    },
    {
      body: createBoardBody,
      response: { 201: BoardResponse, ...commonErrors },
      detail: {
        summary: 'Create a board',
        description:
          'Create a board of the work items of several projects of one workspace. Anyone ' +
          'makes a private board; a shared one takes an owner or admin of the workspace.',
      },
    },
  )

  .patch(
    '/boards/:boardId',
    async ({ params, body, user }) => {
      const userId = requireUser(user).id;
      const board = await managedBoard(params.boardId, userId);
      if (body.teamIds || body.projectIds) {
        const teamIds = body.teamIds ?? board.teamIds;
        const projectIds = body.projectIds ?? board.projectIds;
        if (teamIds.length === 0 && projectIds.length === 0) {
          throw new HttpError(400, 'A board holds at least one team or project');
        }
        // Only what the update adds is checked: the editor may have lost access to a source
        // already on the board, and still saves the board.
        const addedTeams = teamIds.filter((id) => !board.teamIds.includes(id));
        const addedProjects = projectIds.filter((id) => !board.projectIds.includes(id));
        if (
          (addedTeams.length > 0 || addedProjects.length > 0) &&
          (await boardWorkspace(userId, addedTeams, addedProjects)) !== board.workspaceId
        ) {
          throw new HttpError(400, 'A board holds the projects of one workspace');
        }
      }
      if (body.isPrivate === false && board.isPrivate) {
        await assertManagesShared(board.workspaceId, userId);
      }
      await updateBoard(board.id, body, userId);
      return written(board.id, userId);
    },
    {
      params: boardParams,
      body: updateBoardBody,
      response: { 200: BoardResponse, ...commonErrors },
      detail: {
        summary: 'Update a board',
        description:
          'Update a board. Its owner changes a private board, an owner or admin of the ' +
          'workspace a shared one. A board made private becomes the caller’s.',
      },
    },
  )

  .delete(
    '/boards/:boardId',
    async ({ params, user }) => {
      const board = await managedBoard(params.boardId, requireUser(user).id);
      await deleteBoard(board.id);
      return noContent();
    },
    {
      params: boardParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete a board', description: 'Permanently delete a board.' },
    },
  )

  // Favorites are the caller's own: seeing the board is enough.
  .put(
    '/boards/:boardId/favorite',
    async ({ params, user }) => {
      const userId = requireUser(user).id;
      await visibleBoard(params.boardId, userId);
      await addFavorite(userId, 'board', params.boardId);
      return noContent();
    },
    {
      params: boardParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: {
        summary: 'Favorite a board',
        description: 'Add a board to your favorites. A new favorite goes last.',
      },
    },
  )

  .delete(
    '/boards/:boardId/favorite',
    async ({ params, user }) => {
      const userId = requireUser(user).id;
      await visibleBoard(params.boardId, userId);
      await removeFavorite(userId, 'board', params.boardId);
      return noContent();
    },
    {
      params: boardParams,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Unfavorite a board', description: 'Remove a board from your favorites.' },
    },
  );
