import {
  board,
  boardFavorite,
  boardProject,
  boardTeam,
  db,
  project,
  team,
  workspaceManager,
  type DbExecutor,
} from '@repo/db';
import { and, asc, eq, exists, inArray, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { getProjectAccess, getTeamAccess, readableProjectIds } from '#shared/access';
import { HttpError, iso } from '#shared/lib';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import { getWorkspaceRole } from '#modules/workspaces/service';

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

// A shared board is seen by whoever reads the work items of one of its projects and by the
// owner and admins of its workspace, who manage it even when it holds no project yet. A
// private one is seen by its owner alone.
async function visibleTo(userId: string, readable: number[]): Promise<SQL | undefined> {
  const locked = await lockedWorkspaceIds();
  const holds = (sources: SQL) =>
    and(inArray(project.id, readable), eq(team.workspaceId, board.workspaceId), sources);
  const readsProject =
    readable.length > 0
      ? or(
          exists(
            db
              .select({ one: sql`1` })
              .from(boardProject)
              .innerJoin(project, eq(project.id, boardProject.projectId))
              .innerJoin(team, eq(team.id, project.teamId))
              .where(holds(eq(boardProject.boardId, board.id))),
          ),
          exists(
            db
              .select({ one: sql`1` })
              .from(boardTeam)
              .innerJoin(project, eq(project.teamId, boardTeam.teamId))
              .innerJoin(team, eq(team.id, project.teamId))
              .where(holds(eq(boardTeam.boardId, board.id))),
          ),
        )
      : undefined;
  const managesWorkspace = exists(
    db
      .select({ one: sql`1` })
      .from(workspaceManager)
      .where(
        and(
          eq(workspaceManager.workspaceId, board.workspaceId),
          eq(workspaceManager.userId, userId),
        ),
      ),
  );
  return and(
    or(
      eq(board.ownerUserId, userId),
      and(eq(board.isPrivate, false), or(managesWorkspace, readsProject)),
    ),
    locked.size > 0 ? notInArray(board.workspaceId, [...locked]) : undefined,
  );
}

async function selectBoards(userId: string, where?: SQL, visibleOnly = true): Promise<BoardRow[]> {
  const readable = await readableProjectIds(userId, [['work_items', 'read']]);
  const rows = await db
    .select({ row: board, favoriteUserId: boardFavorite.userId })
    .from(board)
    .leftJoin(
      boardFavorite,
      and(eq(boardFavorite.boardId, board.id), eq(boardFavorite.userId, userId)),
    )
    .where(and(visibleOnly ? await visibleTo(userId, readable) : undefined, where))
    .orderBy(asc(board.workspaceId), asc(board.isPrivate), asc(board.position), asc(board.id));
  const ids = rows.map(({ row }) => row.id);
  if (ids.length === 0) return [];
  const sharedIn = [
    ...new Set(rows.filter(({ row }) => !row.isPrivate).map(({ row }) => row.workspaceId)),
  ];
  const [teams, projects, roles, readableTeams] = await Promise.all([
    db.select().from(boardTeam).where(inArray(boardTeam.boardId, ids)),
    db.select().from(boardProject).where(inArray(boardProject.boardId, ids)),
    Promise.all(sharedIn.map((workspaceId) => getWorkspaceRole(workspaceId, userId))),
    sharedIn.length > 0 && readable.length > 0
      ? db
          .selectDistinct({ teamId: project.teamId })
          .from(project)
          .where(inArray(project.id, readable))
      : [],
  ]);
  const manages = new Set(sharedIn.filter((_, i) => roles[i]));
  const readableProjects = new Set(readable);
  const readableTeamIds = new Set(readableTeams.map((row) => row.teamId));
  return rows.map(({ row, favoriteUserId }) => {
    // A reader of a shared board learns only the teams and projects they read themselves.
    const reader = !row.isPrivate && !manages.has(row.workspaceId);
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      name: row.name,
      icon: row.icon,
      filters: row.filters,
      display: row.display,
      isPrivate: row.isPrivate,
      teamIds: teams
        .filter((t) => t.boardId === row.id && (!reader || readableTeamIds.has(t.teamId)))
        .map((t) => t.teamId),
      projectIds: projects
        .filter((p) => p.boardId === row.id && (!reader || readableProjects.has(p.projectId)))
        .map((p) => p.projectId),
      favorite: favoriteUserId !== null,
      createdAt: iso(row.createdAt),
    };
  });
}

export function listBoards(userId: string): Promise<BoardRow[]> {
  return selectBoards(userId);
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

// The workspace of the teams and projects a board is to hold. The caller must reach each of
// them, and they must all sit in one workspace.
export async function boardWorkspace(
  userId: string,
  teamIds: number[],
  projectIds: number[],
): Promise<number> {
  if (teamIds.length === 0 && projectIds.length === 0) {
    throw new HttpError(400, 'A board holds at least one team or project');
  }
  const [teams, projects, teamAccess, projectAccess] = await Promise.all([
    teamIds.length > 0
      ? db.select({ workspaceId: team.workspaceId }).from(team).where(inArray(team.id, teamIds))
      : [],
    projectIds.length > 0
      ? db
          .select({ workspaceId: team.workspaceId })
          .from(project)
          .innerJoin(team, eq(team.id, project.teamId))
          .where(inArray(project.id, projectIds))
      : [],
    Promise.all(teamIds.map((id) => getTeamAccess(id, userId))),
    Promise.all(projectIds.map((id) => getProjectAccess(id, userId))),
  ]);
  if (teams.length < new Set(teamIds).size || teamAccess.some((access) => !access)) {
    throw new HttpError(404, 'Team not found');
  }
  if (projects.length < new Set(projectIds).size || projectAccess.some((access) => !access)) {
    throw new HttpError(404, 'Project not found');
  }
  const workspaces = new Set([...teams, ...projects].map((row) => row.workspaceId));
  if (workspaces.size > 1) throw new HttpError(400, 'A board holds the projects of one workspace');
  return [...workspaces][0];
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

export async function setBoardFavorite(id: number, userId: string, favorite: boolean) {
  if (favorite) {
    await db.insert(boardFavorite).values({ boardId: id, userId }).onConflictDoNothing();
    return;
  }
  await db
    .delete(boardFavorite)
    .where(and(eq(boardFavorite.boardId, id), eq(boardFavorite.userId, userId)));
}
