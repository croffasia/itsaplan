import type { ComponentType } from 'react';
import type {
  AnyFavoriteKind,
  ExtensionFavoriteTarget,
  FavoriteEntry,
  FavoriteItem,
  FavoriteLayoutEntry,
  FavoriteTarget,
} from '@/lib/api/endpoints/favorites';
import {
  boardPath,
  documentPath,
  homePath,
  homeTeamDocumentPath,
  homeWorkspaceDocumentPath,
  initiativeLink,
  issuePath,
  viewPath,
} from '@/utils/paths';

// How the web draws, opens and removes a favorite of a kind an extension adds, by the kind's name
// (`useFavoriteKinds` of `@/cloud`).
export interface FavoriteKindEntry {
  Icon: ComponentType<{ className?: string }>;
  href: (ws: string, target: ExtensionFavoriteTarget) => string;
  remove: (target: ExtensionFavoriteTarget) => Promise<unknown>;
}

export type FavoriteKinds = Record<string, FavoriteKindEntry>;

// The kind of what a favorite marks: a core kind, or the name of an extension's.
export function favoriteKindOf(target: FavoriteTarget): AnyFavoriteKind {
  return target.kind === 'extension' ? target.extensionKind : target.kind;
}

// Where a favorite opens. A project's Docs page opens in its project, a team's or the workspace's
// in Home. One of a kind the web does not know opens the workspace's home.
export function favoriteHref(
  ws: string,
  target: FavoriteTarget,
  kinds: FavoriteKinds = {},
): string {
  switch (target.kind) {
    case 'issue':
      return issuePath(ws, target.projectRef, target.sequenceNumber);
    case 'board':
      return boardPath(ws, target.id);
    case 'initiative':
      return initiativeLink(ws, target.id, null);
    case 'view':
      return viewPath(ws, target.projectRef, target.id);
    case 'document':
      if (target.projectRef) return documentPath(ws, target.projectRef, target.id);
      if (target.teamRef) return homeTeamDocumentPath(ws, target.teamRef, target.id);
      return homeWorkspaceDocumentPath(ws, target.id);
    case 'extension':
      return kinds[target.extensionKind]?.href(ws, target) ?? homePath(ws);
  }
}

// Every favorite of the list, those in folders too.
export function favoriteItems(entries: FavoriteEntry[]): FavoriteItem[] {
  return entries.flatMap((entry) => (entry.type === 'folder' ? entry.favorites : [entry]));
}

export function hasFavorite(entries: FavoriteEntry[], kind: AnyFavoriteKind, id: number): boolean {
  return favoriteItems(entries).some(
    (item) => favoriteKindOf(item.target) === kind && item.target.id === id,
  );
}

// Whether the list holds a favorite whose id is not among `known`, wherever it sits.
export function hasNewFavorite(known: ReadonlySet<number>, entries: FavoriteEntry[]): boolean {
  return favoriteItems(entries).some((item) => !known.has(item.id));
}

export function favoriteLayout(entries: FavoriteEntry[]): FavoriteLayoutEntry[] {
  return entries.map((entry) =>
    entry.type === 'folder'
      ? { type: 'folder', id: entry.id, favoriteIds: entry.favorites.map((item) => item.id) }
      : { type: 'favorite', id: entry.id },
  );
}

// The list with the favorite taken out, wherever it is.
export function withoutFavorite(entries: FavoriteEntry[], favoriteId: number): FavoriteEntry[] {
  return entries.flatMap((entry): FavoriteEntry[] => {
    if (entry.type === 'favorite') return entry.id === favoriteId ? [] : [entry];
    return [{ ...entry, favorites: entry.favorites.filter((item) => item.id !== favoriteId) }];
  });
}

// The list with the favorite moved into a folder, last there, or out of folders (null), right
// after the folder it leaves.
export function moveFavoriteTo(
  entries: FavoriteEntry[],
  favoriteId: number,
  folderId: number | null,
): FavoriteEntry[] {
  const item = favoriteItems(entries).find((one) => one.id === favoriteId);
  if (!item) return entries;
  const from = entries.find(
    (entry) => entry.type === 'folder' && entry.favorites.some((one) => one.id === favoriteId),
  );
  const rest = withoutFavorite(entries, favoriteId);
  if (folderId === null) {
    const at = from
      ? rest.findIndex((entry) => entry.type === 'folder' && entry.id === from.id)
      : -1;
    const moved: FavoriteEntry = { type: 'favorite', ...item };
    return at === -1 ? [...rest, moved] : [...rest.slice(0, at + 1), moved, ...rest.slice(at + 1)];
  }
  return rest.map((entry) =>
    entry.type === 'folder' && entry.id === folderId
      ? { ...entry, favorites: [...entry.favorites, item] }
      : entry,
  );
}

// The list with a favorite dropped beside another one: it joins that one's level, the top of the
// list or its folder, before it or after it.
export function placeFavorite(
  entries: FavoriteEntry[],
  favoriteId: number,
  targetId: number,
  after: boolean,
): FavoriteEntry[] {
  const item = favoriteItems(entries).find((one) => one.id === favoriteId);
  if (!item || favoriteId === targetId) return entries;
  const insert = <T>(list: T[], index: number, one: T) => {
    const at = index + (after ? 1 : 0);
    return [...list.slice(0, at), one, ...list.slice(at)];
  };
  const rest = withoutFavorite(entries, favoriteId);
  const top = rest.findIndex((entry) => entry.type === 'favorite' && entry.id === targetId);
  if (top !== -1) return insert<FavoriteEntry>(rest, top, { type: 'favorite', ...item });
  return rest.map((entry) => {
    if (entry.type !== 'folder') return entry;
    const index = entry.favorites.findIndex((one) => one.id === targetId);
    return index === -1 ? entry : { ...entry, favorites: insert(entry.favorites, index, item) };
  });
}

// The list with one entry moved within its own level: the top of the list, or the folder that
// holds it.
export function moveWithin(
  entries: FavoriteEntry[],
  folderId: number | null,
  from: number,
  to: number,
): FavoriteEntry[] {
  const shift = <T>(list: T[]) => {
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    return next;
  };
  if (folderId === null) return shift(entries);
  return entries.map((entry) =>
    entry.type === 'folder' && entry.id === folderId
      ? { ...entry, favorites: shift(entry.favorites) }
      : entry,
  );
}

type FavoriteFolderEntry = Extract<FavoriteEntry, { type: 'folder' }>;

// A row of the list as drawn: its level (`folderId`, null at the top), its index there and the
// number of entries at that level. A folder row also counts the rows of its own it shows.
export type FavoriteRow = {
  sortId: string;
  id: number;
  folderId: number | null;
  index: number;
  siblings: number;
} & (
  | { kind: 'favorite'; item: FavoriteItem }
  | { kind: 'folder'; folder: FavoriteFolderEntry; shown: number }
);

// The list as rows, each folder followed by what it holds unless `folded`.
export function favoriteRows(
  entries: FavoriteEntry[],
  folded: (folderId: number) => boolean,
): FavoriteRow[] {
  return entries.flatMap((entry, index): FavoriteRow[] => {
    const top = { id: entry.id, folderId: null, index, siblings: entries.length };
    if (entry.type === 'favorite') {
      return [{ ...top, kind: 'favorite', sortId: `favorite:${entry.id}`, item: entry }];
    }
    const inside = folded(entry.id) ? [] : entry.favorites;
    return [
      { ...top, kind: 'folder', sortId: `folder:${entry.id}`, folder: entry, shown: inside.length },
      ...inside.map((item, i): FavoriteRow => ({
        kind: 'favorite',
        sortId: `favorite:${item.id}`,
        id: item.id,
        item,
        folderId: entry.id,
        index: i,
        siblings: entry.favorites.length,
      })),
    ];
  });
}
