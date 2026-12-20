import { board, boardProject, boardTeam, db, favorite, type DbExecutor } from '@repo/db';
import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { readableProjectIds } from '#shared/access';
import { iso } from '#shared/lib';
import { shownSources, visibleTo, type SourceHolder } from './sources';

export interface BoardRow {
  id: number;
  workspaceId: number;
  name: string;
  icon: string | null;
  filters: unknown;
  display: unknown;
  isPrivate: boolean;
  teamIds: number[];
  projectIds: number[];
  favorite: boolean;
  createdAt: string;
}

const BOARD: SourceHolder = {
  id: board.id,
  workspaceId: board.workspaceId,
  isPrivate: board.isPrivate,
  ownerUserId: board.ownerUserId,
  teams: { table: boardTeam, holderId: boardTeam.boardId, teamId: boardTeam.teamId },
  projects: {
    table: boardProject,
    holderId: boardProject.boardId,
    projectId: boardProject.projectId,
  },
};

async function selectBoards(userId: string, where?: SQL, visibleOnly = true): Promise<BoardRow[]> {
  const readable = await readableProjectIds(userId, [['work_items', 'read']]);
  const rows = await db
    .select({ row: board, favoriteId: favorite.id })
    .from(board)
    .leftJoin(favorite, and(eq(favorite.boardId, board.id), eq(favorite.userId, userId)))
    .where(and(visibleOnly ? await visibleTo(BOARD, userId, readable) : undefined, where))
    .orderBy(asc(board.workspaceId), asc(board.isPrivate), asc(board.position), asc(board.id));
  const sources = await shownSources(
    BOARD,
    rows.map(({ row }) => row),
    userId,
    readable,
  );
  return rows.map(({ row, favoriteId }) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    icon: row.icon,
    filters: row.filters,
    display: row.display,
    isPrivate: row.isPrivate,
    ...sources.get(row.id)!,
    favorite: favoriteId !== null,
    createdAt: iso(row.createdAt),
  }));
}

export function listBoards(userId: string): Promise<BoardRow[]> {
  return selectBoards(userId);
}

// The boards among ids that the user sees.
export async function listBoardsByIds(userId: string, ids: number[]): Promise<BoardRow[]> {
  return ids.length === 0 ? [] : selectBoards(userId, inArray(board.id, ids));
}

// Someone else's private board, or a shared one the caller reads no project of, is reported
// as missing, so its id reveals nothing.
export async function getBoard(id: number, userId: string): Promise<BoardRow | null> {
  return (await selectBoards(userId, eq(board.id, id)))[0] ?? null;
}

// A board the caller has just written. It skips the visibility filter, so the board comes back
// even when it holds no project the caller reads.
export async function readBoard(id: number, userId: string): Promise<BoardRow | null> {
  return (await selectBoards(userId, eq(board.id, id), false))[0] ?? null;
}

async function setSources(
  tx: DbExecutor,
  boardId: number,
  sources: { teamIds?: number[]; projectIds?: number[] },
) {
  if (sources.teamIds) {
    await tx.delete(boardTeam).where(eq(boardTeam.boardId, boardId));
    const teamIds = [...new Set(sources.teamIds)];
    if (teamIds.length > 0) {
      await tx.insert(boardTeam).values(teamIds.map((teamId) => ({ boardId, teamId })));
    }
  }
  if (sources.projectIds) {
    await tx.delete(boardProject).where(eq(boardProject.boardId, boardId));
    const projectIds = [...new Set(sources.projectIds)];
    if (projectIds.length > 0) {
      await tx.insert(boardProject).values(projectIds.map((projectId) => ({ boardId, projectId })));
    }
  }
}

export async function createBoard(input: {
  workspaceId: number;
  name: string;
  icon?: string | null;
  filters?: unknown;
  display?: unknown;
  teamIds: number[];
  projectIds: number[];
  ownerUserId: string | null;
}): Promise<number> {
  return db.transaction(async (tx) => {
    const [{ pos }] = await tx
      .select({ pos: sql<number>`COALESCE(MAX(${board.position}) + 1, 0)` })
      .from(board)
      .where(eq(board.workspaceId, input.workspaceId));
    const [row] = await tx
      .insert(board)
      .values({
        workspaceId: input.workspaceId,
        name: input.name,
        icon: input.icon ?? null,
        filters: input.filters ?? {},
        display: input.display ?? {},
        position: Number(pos),
        isPrivate: input.ownerUserId !== null,
        ownerUserId: input.ownerUserId,
      })
      .returning({ id: board.id });
    await setSources(tx, row.id, input);
    return row.id;
  });
}

export async function updateBoard(
  id: number,
  patch: {
    name?: string;
    icon?: string | null;
    filters?: unknown;
    display?: unknown;
    teamIds?: number[];
    projectIds?: number[];
    isPrivate?: boolean;
  },
  userId: string,
): Promise<void> {
  const { name, icon, filters, display, teamIds, projectIds, isPrivate } = patch;
  // Named one by one, so a board's workspace is never written here, whatever the request body
  // holds. A private board belongs to whoever made it private.
  const ownerUserId = isPrivate === undefined ? undefined : isPrivate ? userId : null;
  const set = Object.fromEntries(
    Object.entries({ name, icon, filters, display, isPrivate, ownerUserId }).filter(
      ([, value]) => value !== undefined,
    ),
  );
  await db.transaction(async (tx) => {
    if (Object.keys(set).length > 0) await tx.update(board).set(set).where(eq(board.id, id));
    await setSources(tx, id, { teamIds, projectIds });
  });
}

export async function deleteBoard(id: number): Promise<void> {
  await db.delete(board).where(eq(board.id, id));
}
