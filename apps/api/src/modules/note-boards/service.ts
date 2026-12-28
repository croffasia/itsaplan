import { db, noteBoard, noteBoardMember, project, team, user } from '@repo/db';
import {
  and,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  not,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import { iso, likePattern } from '#shared/lib';
import { projectAccesses } from '#shared/access';
import { getLimits } from '#shared/limits';
import { hasPermission } from '#shared/permissions';
import type { ProjectAccess } from '#shared/workspace-roles';

// Note boards: a freeform canvas of sticky notes. canvas is a jsonb blob owned by
// the UI (React Flow nodes + edges + viewport); this layer stores and returns it
// without inspecting its shape. ownerUserId NULL is a public board (every member
// sees it); a set ownerUserId is a board its owner sees, plus the members granted
// access in note_board_member. Only the creator (createdByUserId) may change that.

// The three states the UI offers, derived from the two columns above: a board with
// an owner and no granted members is private, one with granted members restricted.
export type NoteBoardVisibility = 'public' | 'private' | 'restricted';

export interface NoteBoardRow {
  id: number;
  projectId: number;
  ownerUserId: string | null;
  createdByUserId: string | null;
  visibility: NoteBoardVisibility;
  memberIds: string[];
  name: string;
  canvas: unknown;
  createdAt: string;
  updatedAt: string;
}

// The board without its canvas or member list, for the list a project's MCP tool reads. The
// canvas can be large, so the list omits it; getNoteBoard reads one board whole.
export type NoteBoardSummary = Omit<NoteBoardRow, 'canvas' | 'memberIds'>;

function visibilityOf(ownerUserId: string | null, hasMembers: boolean): NoteBoardVisibility {
  if (ownerUserId === null) return 'public';
  return hasMembers ? 'restricted' : 'private';
}

function mapNoteBoard(row: typeof noteBoard.$inferSelect, memberIds: string[]): NoteBoardRow {
  return {
    id: row.id,
    projectId: row.projectId,
    ownerUserId: row.ownerUserId,
    createdByUserId: row.createdByUserId,
    visibility: visibilityOf(row.ownerUserId, memberIds.length > 0),
    memberIds,
    name: row.name,
    canvas: row.canvas,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

async function memberIdsOf(boardId: number): Promise<string[]> {
  const rows = await db
    .select({ userId: noteBoardMember.userId })
    .from(noteBoardMember)
    .where(eq(noteBoardMember.boardId, boardId));
  return rows.map((r) => r.userId);
}

// Whether a board is shared with anyone, which makes a board with an owner restricted.
const hasMembers = () =>
  exists(
    db
      .select({ one: sql`1` })
      .from(noteBoardMember)
      .where(eq(noteBoardMember.boardId, noteBoard.id)),
  );

// The boards a user may see: every public board, their own, and the private boards they were
// granted.
export function noteBoardVisibleTo(userId: string) {
  return or(
    isNull(noteBoard.ownerUserId),
    eq(noteBoard.ownerUserId, userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(noteBoardMember)
        .where(and(eq(noteBoardMember.boardId, noteBoard.id), eq(noteBoardMember.userId, userId))),
    ),
  );
}

function visibilityIs(visibility: NoteBoardVisibility): SQL | undefined {
  if (visibility === 'public') return isNull(noteBoard.ownerUserId);
  const shared = hasMembers();
  return and(isNotNull(noteBoard.ownerUserId), visibility === 'restricted' ? shared : not(shared));
}

// The boards a user may see in one project, optionally filtered by a name substring,
// most-recently-updated first.
export async function listNoteBoards(
  projectId: number,
  userId: string,
  opts: { q?: string } = {},
): Promise<NoteBoardSummary[]> {
  const rows = await db
    .select({
      id: noteBoard.id,
      projectId: noteBoard.projectId,
      ownerUserId: noteBoard.ownerUserId,
      createdByUserId: noteBoard.createdByUserId,
      name: noteBoard.name,
      createdAt: noteBoard.createdAt,
      updatedAt: noteBoard.updatedAt,
      shared: hasMembers(),
    })
    .from(noteBoard)
    .where(
      and(
        eq(noteBoard.projectId, projectId),
        noteBoardVisibleTo(userId),
        opts.q ? ilike(noteBoard.name, likePattern(opts.q)) : undefined,
      ),
    )
    .orderBy(desc(noteBoard.updatedAt), noteBoard.id);

  return rows.map(({ shared, ...row }) => ({
    ...row,
    visibility: visibilityOf(row.ownerUserId, Boolean(shared)),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }));
}

export async function getNoteBoard(id: number): Promise<NoteBoardRow | null> {
  const [row] = await db.select().from(noteBoard).where(eq(noteBoard.id, id));
  return row ? mapNoteBoard(row, await memberIdsOf(id)) : null;
}

export async function createNoteBoard(input: {
  projectId: number;
  ownerUserId: string | null;
  createdByUserId: string;
  name: string;
  canvas?: unknown;
}): Promise<NoteBoardRow> {
  const [row] = await db
    .insert(noteBoard)
    .values({
      projectId: input.projectId,
      ownerUserId: input.ownerUserId,
      createdByUserId: input.createdByUserId,
      name: input.name,
      canvas: input.canvas ?? {},
    })
    .returning();
  return mapNoteBoard(row, []);
}

// memberIds replaces the board's granted members as a whole; leave it out to keep
// them. It is only meaningful on a board with an owner — a public board is visible
// to everyone anyway, so the caller clears the list when making a board public.
export async function updateNoteBoard(
  id: number,
  patch: {
    name?: string;
    canvas?: unknown;
    ownerUserId?: string | null;
    memberIds?: string[];
  },
): Promise<NoteBoardRow | null> {
  const { memberIds, ...columns } = patch;
  const [row] = await db
    .update(noteBoard)
    .set({ ...columns, updatedAt: sql`now()` })
    .where(eq(noteBoard.id, id))
    .returning();
  if (!row) return null;
  if (memberIds) await replaceNoteBoardMembers(id, memberIds);
  return mapNoteBoard(row, memberIds ?? (await memberIdsOf(id)));
}

async function replaceNoteBoardMembers(boardId: number, userIds: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(noteBoardMember).where(eq(noteBoardMember.boardId, boardId));
    if (userIds.length) {
      await tx.insert(noteBoardMember).values(userIds.map((userId) => ({ boardId, userId })));
    }
  });
}

export async function deleteNoteBoard(id: number): Promise<void> {
  await db.delete(noteBoard).where(eq(noteBoard.id, id));
}

// The projects among projectIds that have notes on and whose notes the user reads, archived
// ones included, with the user's access there. A workspace whose limits block notes reads as off
// whatever the project stored, as in mapProject.
export async function noteBoardAccesses(
  userId: string,
  projectIds: number[],
): Promise<Map<number, ProjectAccess>> {
  const accesses = await projectAccesses(userId, {
    projectIds: [...new Set(projectIds)],
    includeArchived: true,
  });
  const readable = [...accesses]
    .filter(([, access]) => hasPermission(access.permissions, 'note_boards', 'read'))
    .map(([id]) => id);
  if (readable.length === 0) return new Map();
  const rows = await db
    .select({ id: project.id, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(inArray(project.id, readable), eq(project.notesEnabled, true)));
  const blocked = new Set<number>();
  for (const workspaceId of new Set(rows.map((row) => row.workspaceId))) {
    const { blockedFeatures } = await getLimits(workspaceId);
    if (blockedFeatures.includes('notes')) blocked.add(workspaceId);
  }
  return new Map(
    rows
      .filter((row) => !blocked.has(row.workspaceId))
      .map((row) => [row.id, accesses.get(row.id)!]),
  );
}

export type NoteBoardListSort = 'name' | 'team' | 'project' | 'createdBy' | 'updated';

function listOrder(sort: NoteBoardListSort, dir: 'asc' | 'desc'): SQL[] {
  const by = (expr: SQL | AnyColumn) =>
    dir === 'desc' ? sql`${expr} desc nulls last` : sql`${expr} asc nulls last`;
  const key = {
    name: sql`lower(${noteBoard.name})`,
    team: sql`lower(${team.name})`,
    project: sql`lower(${project.name})`,
    createdBy: sql`lower(${user.name})`,
    updated: noteBoard.updatedAt,
  }[sort];
  return [by(key), by(noteBoard.id)];
}

// One page of the boards a user sees in the projects of `accesses`, with who created each and what the user may do with it. The rows and the total are two queries;
// nothing is read per board.
export async function pageNoteBoards(
  userId: string,
  accesses: Map<number, ProjectAccess>,
  opts: {
    search?: string;
    visibility?: NoteBoardVisibility[];
    createdBy?: string[];
    sort: NoteBoardListSort;
    dir: 'asc' | 'desc';
    limit: number;
    offset: number;
  },
) {
  if (accesses.size === 0) return { items: [], total: 0 };
  const search = opts.search?.trim();
  const where = and(
    inArray(noteBoard.projectId, [...accesses.keys()]),
    noteBoardVisibleTo(userId),
    search ? ilike(noteBoard.name, likePattern(search)) : undefined,
    opts.visibility?.length ? or(...opts.visibility.map(visibilityIs)) : undefined,
    opts.createdBy?.length ? inArray(noteBoard.createdByUserId, opts.createdBy) : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: noteBoard.id,
        projectId: noteBoard.projectId,
        name: noteBoard.name,
        ownerUserId: noteBoard.ownerUserId,
        updatedAt: noteBoard.updatedAt,
        shared: hasMembers(),
        archivedAt: project.archivedAt,
        creatorId: user.id,
        creatorName: user.name,
        creatorImage: user.image,
      })
      .from(noteBoard)
      .innerJoin(project, eq(project.id, noteBoard.projectId))
      .innerJoin(team, eq(team.id, project.teamId))
      .leftJoin(user, eq(user.id, noteBoard.createdByUserId))
      .where(where)
      .orderBy(...listOrder(opts.sort, opts.dir))
      .limit(opts.limit)
      .offset(opts.offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(noteBoard)
      .where(where),
  ]);

  const items = rows.map((row) => {
    const access = accesses.get(row.projectId)!;
    const may = (action: 'edit' | 'delete') =>
      !row.archivedAt && hasPermission(access.permissions, 'note_boards', action);
    return {
      id: row.id,
      projectId: row.projectId,
      name: row.name,
      visibility: visibilityOf(row.ownerUserId, Boolean(row.shared)),
      creator: row.creatorId
        ? { id: row.creatorId, name: row.creatorName!, image: row.creatorImage }
        : null,
      updatedAt: iso(row.updatedAt),
      canEdit: may('edit'),
      // The same rule as the delete route: another member's private or restricted board is
      // deleted only by a project owner.
      canDelete:
        may('delete') &&
        (access.role === 'owner' || row.ownerUserId === null || row.ownerUserId === userId),
    };
  });
  return { items, total };
}

// The people who created a board the user sees in these projects, for the list's filter.
export function listNoteBoardCreatorOptions(userId: string, projectIds: number[]) {
  if (projectIds.length === 0) return Promise.resolve([]);
  return db
    .selectDistinct({ id: user.id, name: user.name, image: user.image })
    .from(noteBoard)
    .innerJoin(user, eq(user.id, noteBoard.createdByUserId))
    .where(and(inArray(noteBoard.projectId, projectIds), noteBoardVisibleTo(userId)))
    .orderBy(user.name, user.id);
}

// The projects among projectIds that are not archived, so a board can be created there.
export async function listOpenNoteProjects(projectIds: number[]): Promise<number[]> {
  if (projectIds.length === 0) return [];
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .where(and(inArray(project.id, projectIds), isNull(project.archivedAt)))
    .orderBy(project.id);
  return rows.map((row) => row.id);
}
