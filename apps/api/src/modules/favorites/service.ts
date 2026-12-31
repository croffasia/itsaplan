import {
  board,
  db,
  favorite,
  favoriteFolder,
  initiative,
  issue,
  project,
  projectDocument,
  projectView,
  team,
  user,
  type DbExecutor,
} from '@repo/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { projectAccesses, readableProjectIds } from '#shared/access';
import { HttpError } from '#shared/lib';
import { hasPermission } from '#shared/permissions';
import { listBoardsByIds } from '#modules/boards/service';
import { favoriteDocuments, homeSpaces } from '#modules/documents/service';
import { homeScope, listInitiativeOptionsByIds } from '#modules/initiatives/service';
import { favoriteIssues } from '#modules/issues/favorites';
import { favoriteViews } from '#modules/views/service';
import { seesWorkspace } from '#modules/workspaces/service';
import { favoriteKindSource } from './extension';

// A user's favorites: their own shortcuts, kept per workspace, in their own order, some of them in
// folders. A favorite is the user's own and grants nothing: it outlives a lost access, and is
// left out of the list until the access comes back. An extension of the api adds kinds of its
// own (`setFavoriteKinds`, `./extension`), which it resolves itself.

export type FavoriteKind = 'issue' | 'board' | 'initiative' | 'view' | 'document';

// A kind of the core's, or one an extension added.
export type AnyFavoriteKind = FavoriteKind | (string & {});

const targetKey = {
  issue: 'issueId',
  board: 'boardId',
  initiative: 'initiativeId',
  view: 'viewId',
  document: 'documentId',
} as const;

export type FavoriteTarget =
  | {
      kind: 'issue';
      id: number;
      title: string;
      identifier: string;
      sequenceNumber: number;
      projectRef: string;
      stateType: string;
      color: string;
      archived: boolean;
    }
  | { kind: 'board'; id: number; title: string; icon: string | null }
  | { kind: 'initiative'; id: number; title: string }
  | { kind: 'view'; id: number; title: string; icon: string | null; projectRef: string }
  | {
      kind: 'document';
      id: number;
      title: string;
      icon: string | null;
      projectRef: string | null;
      teamRef: string | null;
    }
  | {
      kind: 'extension';
      extensionKind: string;
      id: number;
      title: string;
      projectRef: string | null;
    };

export interface FavoriteItem {
  id: number;
  target: FavoriteTarget;
}

export type FavoriteEntry =
  | ({ type: 'favorite' } & FavoriteItem)
  | { type: 'folder'; id: number; name: string; favorites: FavoriteItem[] };

export type FavoriteLayoutEntry =
  { type: 'favorite'; id: number } | { type: 'folder'; id: number; favoriteIds: number[] };

type FavoriteRow = typeof favorite.$inferSelect;
type FolderRow = typeof favoriteFolder.$inferSelect;
type TopEntry = { type: 'favorite' | 'folder'; id: number };

const isCoreKind = (kind: string): kind is FavoriteKind => Object.hasOwn(targetKey, kind);

// The columns a favorite of the kind marks its object in, and the condition that finds it.
function targetOf(kind: AnyFavoriteKind, id: number) {
  if (isCoreKind(kind)) {
    return { values: { [targetKey[kind]]: id }, where: eq(favorite[targetKey[kind]], id) };
  }
  return {
    values: { extensionKind: kind, extensionId: id },
    where: and(eq(favorite.extensionKind, kind), eq(favorite.extensionId, id)),
  };
}

async function workspaceOf(kind: AnyFavoriteKind, id: number): Promise<number | null> {
  if (!isCoreKind(kind)) return (await favoriteKindSource(kind)?.workspaceOf(id)) ?? null;
  const query = {
    issue: () =>
      db
        .select({ workspaceId: team.workspaceId })
        .from(issue)
        .innerJoin(project, eq(project.id, issue.projectId))
        .innerJoin(team, eq(team.id, project.teamId))
        .where(and(eq(issue.id, id), isNull(issue.deletedAt))),
    board: () => db.select({ workspaceId: board.workspaceId }).from(board).where(eq(board.id, id)),
    initiative: () =>
      db
        .select({ workspaceId: initiative.workspaceId })
        .from(initiative)
        .where(eq(initiative.id, id)),
    view: () =>
      db
        .select({ workspaceId: team.workspaceId })
        .from(projectView)
        .innerJoin(project, eq(project.id, projectView.projectId))
        .innerJoin(team, eq(team.id, project.teamId))
        .where(eq(projectView.id, id)),
    document: () =>
      db
        .select({ workspaceId: projectDocument.workspaceId })
        .from(projectDocument)
        .where(eq(projectDocument.id, id)),
  }[kind];
  const [row] = await query();
  return row?.workspaceId ?? null;
}

// The positions of the folders and of the favorites in no folder: the top of the list.
function topPositions(userId: string, workspaceId: number) {
  return sql`(
    select ${favorite.position} as p from ${favorite}
    where ${favorite.userId} = ${userId} and ${favorite.workspaceId} = ${workspaceId}
      and ${favorite.folderId} is null
    union all
    select ${favoriteFolder.position} from ${favoriteFolder}
    where ${favoriteFolder.userId} = ${userId} and ${favoriteFolder.workspaceId} = ${workspaceId}
  )`;
}

// A new favorite goes last. Adding one again keeps the place it has. A kind no extension answers
// for has no object to mark: 404.
export async function addFavorite(
  userId: string,
  kind: AnyFavoriteKind,
  id: number,
): Promise<void> {
  const workspaceId = await workspaceOf(kind, id);
  if (workspaceId === null) throw new HttpError(404, 'Not found');
  await db
    .insert(favorite)
    .values({
      userId,
      workspaceId,
      ...targetOf(kind, id).values,
      position: sql`(select coalesce(max(p) + 1, 0) from ${topPositions(userId, workspaceId)} as top)`,
    })
    .onConflictDoNothing();
}

export async function removeFavorite(
  userId: string,
  kind: AnyFavoriteKind,
  id: number,
): Promise<void> {
  await db.delete(favorite).where(and(targetOf(kind, id).where, eq(favorite.userId, userId)));
}

async function assertSeesWorkspace(workspaceId: number, userId: string): Promise<void> {
  if (!(await seesWorkspace(workspaceId, userId))) throw new HttpError(404, 'Workspace not found');
}

// What the favorites of the extensions' kinds mark, asked of each kind once, keyed
// "extension:<kind>:<id>". The favorites of an object that no longer exists are deleted.
async function extensionTargets(
  rows: FavoriteRow[],
  workspaceId: number,
  userId: string,
): Promise<Map<string, FavoriteTarget>> {
  const byKind = new Map<string, number[]>();
  for (const row of rows) {
    if (row.extensionKind === null || row.extensionId === null) continue;
    byKind.set(row.extensionKind, [...(byKind.get(row.extensionKind) ?? []), row.extensionId]);
  }
  const found = new Map<string, FavoriteTarget>();
  await Promise.all(
    [...byKind].map(async ([kind, ids]) => {
      const source = favoriteKindSource(kind);
      if (!source) return;
      const answer = await source.targets(ids, { workspaceId, userId });
      for (const [id, target] of answer.found) {
        found.set(`extension:${kind}:${id}`, {
          kind: 'extension',
          extensionKind: kind,
          id,
          ...target,
        });
      }
      if (answer.gone.length) {
        await db
          .delete(favorite)
          .where(and(eq(favorite.extensionKind, kind), inArray(favorite.extensionId, answer.gone)));
      }
    }),
  );
  return found;
}

// The key of what a favorite marks, as `targetsOf` finds it.
function rowKey(row: FavoriteRow): string | null {
  if (row.extensionKind !== null) return `extension:${row.extensionKind}:${row.extensionId}`;
  const kind = (Object.keys(targetKey) as FavoriteKind[]).find((k) => row[targetKey[k]] !== null);
  return kind ? `${kind}:${row[targetKey[kind]]}` : null;
}

// A person keeps their own board when their roles close the work items of every project of the
// workspace, but cannot open it.
async function favoriteBoards(ids: number[], workspaceId: number, userId: string) {
  if (ids.length === 0) return [];
  const accesses = [...(await projectAccesses(userId, { workspaceId })).values()];
  const closed =
    accesses.length > 0 &&
    !accesses.some((access) => hasPermission(access.permissions, 'work_items', 'read'));
  return closed ? [] : listBoardsByIds(userId, ids);
}

// What each favorite marks, among those the user may open now.
async function targetsOf(
  rows: FavoriteRow[],
  workspaceId: number,
  userId: string,
  headers: Headers,
): Promise<Map<number, FavoriteTarget>> {
  const ids = (key: (typeof targetKey)[FavoriteKind]) =>
    rows.flatMap((row) => {
      const id = row[key];
      return id === null ? [] : [id];
    });
  const issueIds = ids('issueId');
  const viewIds = ids('viewId');
  const documentIds = ids('documentId');
  const initiativeIds = ids('initiativeId');
  const [workItemProjects, viewProjects, documentProjects] = await Promise.all([
    issueIds.length ? readableProjectIds(userId, [['work_items', 'read']]) : [],
    viewIds.length ? readableProjectIds(userId, [['views', 'read']]) : [],
    documentIds.length ? readableProjectIds(userId, [['documents', 'read']]) : [],
  ]);
  const [issues, boards, initiatives, views, documents, extensions] = await Promise.all([
    favoriteIssues(issueIds, workItemProjects),
    favoriteBoards(ids('boardId'), workspaceId, userId),
    initiativeIds.length
      ? homeScope(workspaceId, userId, null, headers).then((scope) =>
          listInitiativeOptionsByIds(scope, initiativeIds),
        )
      : [],
    favoriteViews(viewIds, viewProjects, userId),
    documentIds.length
      ? homeSpaces(workspaceId, userId, documentProjects).then(({ spaces }) =>
          favoriteDocuments(spaces, userId, documentIds),
        )
      : [],
    extensionTargets(rows, workspaceId, userId),
  ]);
  const found = new Map<string, FavoriteTarget>(extensions);
  for (const { id, ...row } of issues) found.set(`issue:${id}`, { kind: 'issue', id, ...row });
  for (const row of boards) {
    found.set(`board:${row.id}`, { kind: 'board', id: row.id, title: row.name, icon: row.icon });
  }
  for (const row of initiatives) {
    found.set(`initiative:${row.id}`, { kind: 'initiative', id: row.id, title: row.title });
  }
  for (const { id, name, ...row } of views) {
    found.set(`view:${id}`, { kind: 'view', id, title: name, ...row });
  }
  for (const { id, ...row } of documents) {
    found.set(`document:${id}`, { kind: 'document', id, ...row });
  }
  const out = new Map<number, FavoriteTarget>();
  for (const row of rows) {
    const key = rowKey(row);
    const target = key && found.get(key);
    if (target) out.set(row.id, target);
  }
  return out;
}

const byPlace = (a: { position: number; id: number }, b: { position: number; id: number }) =>
  a.position - b.position || a.id - b.id;

async function loadLayout(executor: DbExecutor, userId: string, workspaceId: number) {
  const mine = <T extends typeof favorite | typeof favoriteFolder>(table: T) =>
    and(eq(table.userId, userId), eq(table.workspaceId, workspaceId));
  const [rows, folders] = await Promise.all([
    executor.select().from(favorite).where(mine(favorite)),
    executor.select().from(favoriteFolder).where(mine(favoriteFolder)),
  ]);
  return { rows: rows.sort(byPlace), folders: folders.sort(byPlace) };
}

// The folders and the favorites in no folder, in their order.
function topOf(rows: FavoriteRow[], folders: FolderRow[]) {
  return [
    ...folders.map((row) => ({ type: 'folder' as const, id: row.id, position: row.position })),
    ...rows
      .filter((row) => row.folderId === null)
      .map((row) => ({ type: 'favorite' as const, id: row.id, position: row.position })),
  ].sort((a, b) => a.position - b.position || (a.type === b.type ? a.id - b.id : 0));
}

export async function listFavorites(
  workspaceId: number,
  userId: string,
  headers: Headers,
): Promise<FavoriteEntry[]> {
  await assertSeesWorkspace(workspaceId, userId);
  const { rows, folders } = await loadLayout(db, userId, workspaceId);
  const targets = await targetsOf(rows, workspaceId, userId, headers);
  const item = (id: number): FavoriteItem[] => {
    const target = targets.get(id);
    return target ? [{ id, target }] : [];
  };
  const names = new Map(folders.map((row) => [row.id, row.name]));
  return topOf(rows, folders).flatMap((entry): FavoriteEntry[] => {
    if (entry.type === 'favorite') {
      return item(entry.id).map((it) => ({ type: 'favorite', ...it }));
    }
    return [
      {
        type: 'folder',
        id: entry.id,
        name: names.get(entry.id)!,
        favorites: rows.filter((row) => row.folderId === entry.id).flatMap((row) => item(row.id)),
      },
    ];
  });
}

// Writes the order: each entry of `top` takes its index there and leaves its folder, each
// favorite of `inside` takes its folder and its index in it. A row already in place is left.
async function writeLayout(
  executor: DbExecutor,
  rows: FavoriteRow[],
  folders: FolderRow[],
  top: TopEntry[],
  inside: Map<number, number[]>,
): Promise<void> {
  const favorites = new Map(rows.map((row) => [row.id, row]));
  const folderRows = new Map(folders.map((row) => [row.id, row]));
  const place = async (id: number, folderId: number | null, position: number) => {
    const row = favorites.get(id)!;
    if (row.folderId === folderId && row.position === position) return;
    await executor.update(favorite).set({ folderId, position }).where(eq(favorite.id, id));
  };
  for (const [position, entry] of top.entries()) {
    if (entry.type === 'favorite') {
      await place(entry.id, null, position);
    } else if (folderRows.get(entry.id)!.position !== position) {
      await executor
        .update(favoriteFolder)
        .set({ position })
        .where(eq(favoriteFolder.id, entry.id));
    }
  }
  for (const [folderId, ids] of inside) {
    for (const [position, id] of ids.entries()) await place(id, folderId, position);
  }
}

// Two writes of one user's order at once would each lock the rows in their own order.
async function lockUser(executor: DbExecutor, userId: string): Promise<void> {
  await executor.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
}

// Sets the order of the list and what each folder holds, in one transaction. Ids that are not the
// user's favorites or folders in the workspace are skipped. What the entries leave out keeps its
// folder and its order, after the listed ones: a favorite the user cannot open now, or one added
// in another tab meanwhile.
export async function setFavoriteLayout(
  workspaceId: number,
  userId: string,
  entries: FavoriteLayoutEntry[],
): Promise<void> {
  await assertSeesWorkspace(workspaceId, userId);
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const { rows, folders } = await loadLayout(tx, userId, workspaceId);
    const favoriteIds = new Set(rows.map((row) => row.id));
    const folderIds = new Set(folders.map((row) => row.id));
    const placed = new Set<string>();
    const claim = (type: TopEntry['type'], id: number) => {
      const known = type === 'favorite' ? favoriteIds.has(id) : folderIds.has(id);
      if (!known || placed.has(`${type}:${id}`)) return false;
      placed.add(`${type}:${id}`);
      return true;
    };
    const top: TopEntry[] = [];
    const inside = new Map<number, number[]>();
    for (const entry of entries) {
      if (!claim(entry.type, entry.id)) continue;
      top.push({ type: entry.type, id: entry.id });
      if (entry.type === 'folder') {
        inside.set(
          entry.id,
          entry.favoriteIds.filter((id) => claim('favorite', id)),
        );
      }
    }
    for (const entry of topOf(rows, folders)) {
      if (claim(entry.type, entry.id)) top.push(entry);
    }
    for (const row of rows) {
      if (row.folderId === null || !claim('favorite', row.id)) continue;
      inside.set(row.folderId, [...(inside.get(row.folderId) ?? []), row.id]);
    }
    await writeLayout(tx, rows, folders, top, inside);
  });
}

// A new folder goes first, beside the button that makes it.
export async function createFavoriteFolder(
  workspaceId: number,
  userId: string,
  name: string,
): Promise<{ id: number; name: string }> {
  await assertSeesWorkspace(workspaceId, userId);
  const [row] = await db
    .insert(favoriteFolder)
    .values({
      userId,
      workspaceId,
      name: folderName(name),
      position: sql`(select coalesce(min(p) - 1, 0) from ${topPositions(userId, workspaceId)} as top)`,
    })
    .returning({ id: favoriteFolder.id, name: favoriteFolder.name });
  return row!;
}

function folderName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new HttpError(400, 'A folder needs a name');
  return trimmed;
}

export async function renameFavoriteFolder(
  folderId: number,
  userId: string,
  name: string,
): Promise<{ id: number; name: string }> {
  const [row] = await db
    .update(favoriteFolder)
    .set({ name: folderName(name) })
    .where(and(eq(favoriteFolder.id, folderId), eq(favoriteFolder.userId, userId)))
    .returning({ id: favoriteFolder.id, name: favoriteFolder.name });
  if (!row) throw new HttpError(404, 'Folder not found');
  return row;
}

// Empties the user's list in the workspace: every favorite, those the user cannot open now too,
// and every folder. The objects they mark stay.
export async function clearFavorites(workspaceId: number, userId: string): Promise<void> {
  await assertSeesWorkspace(workspaceId, userId);
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    await tx
      .delete(favorite)
      .where(and(eq(favorite.userId, userId), eq(favorite.workspaceId, workspaceId)));
    await tx
      .delete(favoriteFolder)
      .where(and(eq(favoriteFolder.userId, userId), eq(favoriteFolder.workspaceId, workspaceId)));
  });
}

// Deleting a folder keeps its favorites: they take its place in the list, in their order.
export async function deleteFavoriteFolder(folderId: number, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [folder] = await tx
      .select()
      .from(favoriteFolder)
      .where(and(eq(favoriteFolder.id, folderId), eq(favoriteFolder.userId, userId)));
    if (!folder) throw new HttpError(404, 'Folder not found');
    const { rows, folders } = await loadLayout(tx, userId, folder.workspaceId);
    const held = rows
      .filter((row) => row.folderId === folderId)
      .map((row) => ({ type: 'favorite' as const, id: row.id }));
    const top = topOf(rows, folders).flatMap(({ type, id }) =>
      type === 'folder' && id === folderId ? held : [{ type, id }],
    );
    await writeLayout(tx, rows, folders, top, new Map());
    await tx.delete(favoriteFolder).where(eq(favoriteFolder.id, folderId));
  });
}
