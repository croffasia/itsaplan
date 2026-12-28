import { request } from '@/lib/api/core/client';
import type { StateType } from '@/lib/api/endpoints/columns';

// The signed-in user's favorites in a workspace: their own shortcuts, opened from the star on the
// sidebar rail. Each kind is added and removed on its own route (setIssueFavorite and the like);
// these routes list and arrange them. An extension adds kinds of its own (`useFavoriteKinds` of
// `@/cloud`).

export type FavoriteKind = 'issue' | 'board' | 'initiative' | 'view' | 'document';

// A kind of the core's, or the name of one an extension added.
export type AnyFavoriteKind = FavoriteKind | (string & {});

// An object of a kind an extension adds, in its project ("<teamRef>.<key>") or in none.
export interface ExtensionFavoriteTarget {
  kind: 'extension';
  extensionKind: string;
  id: number;
  title: string;
  projectRef: string | null;
}

// What a favorite marks, with what its row shows and links to. A Docs page in a team's space has
// a teamRef, one in the workspace's space neither ref.
export type FavoriteTarget =
  | {
      kind: 'issue';
      id: number;
      title: string;
      identifier: string;
      sequenceNumber: number;
      projectRef: string;
      stateType: StateType;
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
  | ExtensionFavoriteTarget;

export interface FavoriteItem {
  id: number;
  target: FavoriteTarget;
}

export type FavoriteEntry =
  | ({ type: 'favorite' } & FavoriteItem)
  | { type: 'folder'; id: number; name: string; favorites: FavoriteItem[] };

export type FavoriteLayoutEntry =
  { type: 'favorite'; id: number } | { type: 'folder'; id: number; favoriteIds: number[] };

export interface FavoriteFolder {
  id: number;
  name: string;
}

export const listFavorites = (workspaceId: number) =>
  request<FavoriteEntry[]>(`/workspaces/${workspaceId}/favorites`);

// Removes all the caller's favorites and folders in the workspace.
export const clearFavorites = (workspaceId: number) =>
  request<void>(`/workspaces/${workspaceId}/favorites`, { method: 'DELETE' });

// Sets the order from the top and what each folder holds, and returns the list.
export const arrangeFavorites = (workspaceId: number, entries: FavoriteLayoutEntry[]) =>
  request<FavoriteEntry[]>(`/workspaces/${workspaceId}/favorites/layout`, {
    method: 'PUT',
    body: JSON.stringify({ entries }),
  });

export const createFavoriteFolder = (workspaceId: number, name: string) =>
  request<FavoriteFolder>(`/workspaces/${workspaceId}/favorites/folders`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });

export const renameFavoriteFolder = (folderId: number, name: string) =>
  request<FavoriteFolder>(`/favorites/folders/${folderId}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });

// The folder's favorites stay and take its place in the list.
export const deleteFavoriteFolder = (folderId: number) =>
  request<void>(`/favorites/folders/${folderId}`, { method: 'DELETE' });
