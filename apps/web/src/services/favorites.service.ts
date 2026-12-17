import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFavoriteKinds } from '@/cloud';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { setBoardFavorite } from '@/lib/api/endpoints/boards';
import { setDocumentFavorite } from '@/lib/api/endpoints/documents';
import {
  arrangeFavorites,
  clearFavorites,
  createFavoriteFolder,
  deleteFavoriteFolder,
  listFavorites,
  renameFavoriteFolder,
  type AnyFavoriteKind,
  type FavoriteEntry,
  type FavoriteTarget,
} from '@/lib/api/endpoints/favorites';
import { setInitiativeFavorite } from '@/lib/api/endpoints/initiatives';
import { setIssueFavorite } from '@/lib/api/endpoints/issues';
import { setViewFavorite } from '@/lib/api/endpoints/views';
import { favoriteLayout, hasFavorite, withoutFavorite } from '@/utils/favorites';
import { qk } from '@/services/queryKeys';

// The favorites of the workspace the page is in. Fetched again on every mount: a rename or delete
// of a favorited object does not invalidate it, and the rail's list mounts it as it opens.
export function useFavoritesQuery(enabled = true) {
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  return useQuery({
    queryKey: qk.favorites(workspaceId ?? 0),
    queryFn: () => listFavorites(workspaceId!),
    enabled: enabled && workspaceId !== null,
    refetchOnMount: 'always',
  });
}

// Whether the issue, board or page, or an object of an extension's kind, is among the favorites;
// undefined until the list loads.
export function useIsFavorite(kind: AnyFavoriteKind, id: number | null, enabled = true) {
  const { data } = useFavoritesQuery(enabled && id !== null);
  return data && id !== null ? hasFavorite(data, kind, id) : undefined;
}

function useFavoritesCache() {
  const qc = useQueryClient();
  const workspaceId = useCurrentWorkspace()?.id ?? 0;
  const key = qk.favorites(workspaceId);
  return {
    workspaceId,
    key,
    // Sets the list at once and returns what it was, to restore on a failure.
    async write(next: (entries: FavoriteEntry[]) => FavoriteEntry[]) {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<FavoriteEntry[]>(key);
      if (previous) qc.setQueryData<FavoriteEntry[]>(key, next(previous));
      return previous;
    },
    restore(previous: FavoriteEntry[] | undefined) {
      if (previous) qc.setQueryData(key, previous);
    },
    refetch: () => qc.invalidateQueries({ queryKey: key }),
  };
}

// Sends the order of the list as the user arranged it. The list moves at once.
export function useArrangeFavorites() {
  const qc = useQueryClient();
  const cache = useFavoritesCache();
  return useMutation({
    mutationFn: (entries: FavoriteEntry[]) =>
      arrangeFavorites(cache.workspaceId, favoriteLayout(entries)),
    onMutate: (entries) => cache.write(() => entries),
    onError: (_err, _entries, previous) => cache.restore(previous),
    onSuccess: (entries) => qc.setQueryData(cache.key, entries),
  });
}

// Takes a favorite out from the list. The star of the object turns off with it. One of an
// extension's kind is removed as the kind removes it.
export function useRemoveFavorite() {
  const qc = useQueryClient();
  const cache = useFavoritesCache();
  const kinds = useFavoriteKinds();
  return useMutation({
    mutationFn: async ({ target }: { favoriteId: number; target: FavoriteTarget }) => {
      if (target.kind === 'extension') {
        const kind = kinds[target.extensionKind];
        if (!kind) throw new Error(`Unknown favorite kind: ${target.extensionKind}`);
        await kind.remove(target);
        return;
      }
      const remove = {
        issue: setIssueFavorite,
        board: setBoardFavorite,
        initiative: setInitiativeFavorite,
        view: setViewFavorite,
        document: setDocumentFavorite,
      }[target.kind];
      await remove(target.id, false);
    },
    onMutate: ({ favoriteId }) => cache.write((entries) => withoutFavorite(entries, favoriteId)),
    onError: (_err, _vars, previous) => cache.restore(previous),
    onSettled: (_data, _err, { target }) => {
      void cache.refetch();
      const owners = {
        issue: [],
        board: [qk.boards],
        initiative: [qk.anyInitiative, qk.anyInitiatives],
        view: target.kind === 'view' ? [qk.views(target.projectRef)] : [],
        document: [qk.anyDocuments],
        extension: [],
      }[target.kind];
      for (const queryKey of owners) void qc.invalidateQueries({ queryKey });
    },
  });
}

// Empties the list, folders too. The stars of the objects turn off with it.
export function useClearFavorites() {
  const qc = useQueryClient();
  const cache = useFavoritesCache();
  return useMutation({
    mutationFn: () => clearFavorites(cache.workspaceId),
    onMutate: () => cache.write(() => []),
    onError: (_err, _vars, previous) => cache.restore(previous),
    onSettled: () => {
      void cache.refetch();
      const owners = [qk.boards, qk.anyInitiative, qk.anyInitiatives, qk.anyViews, qk.anyDocuments];
      for (const queryKey of owners) void qc.invalidateQueries({ queryKey });
    },
  });
}

// A new folder goes first in the list.
export function useCreateFavoriteFolder() {
  const cache = useFavoritesCache();
  return useMutation({
    mutationFn: (name: string) => createFavoriteFolder(cache.workspaceId, name),
    onSuccess: async (folder) => {
      await cache.write((entries) => [{ type: 'folder', ...folder, favorites: [] }, ...entries]);
      void cache.refetch();
    },
  });
}

export function useRenameFavoriteFolder() {
  const cache = useFavoritesCache();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => renameFavoriteFolder(id, name),
    onMutate: ({ id, name }) =>
      cache.write((entries) =>
        entries.map((entry) =>
          entry.type === 'folder' && entry.id === id ? { ...entry, name } : entry,
        ),
      ),
    onError: (_err, _vars, previous) => cache.restore(previous),
    onSettled: () => void cache.refetch(),
  });
}

// The folder's favorites stay, in its place.
export function useDeleteFavoriteFolder() {
  const cache = useFavoritesCache();
  return useMutation({
    mutationFn: (id: number) => deleteFavoriteFolder(id),
    onMutate: (id) =>
      cache.write((entries) =>
        entries.flatMap((entry): FavoriteEntry[] =>
          entry.type === 'folder' && entry.id === id
            ? entry.favorites.map((item) => ({ type: 'favorite', ...item }))
            : [entry],
        ),
      ),
    onError: (_err, _id, previous) => cache.restore(previous),
    onSettled: () => void cache.refetch(),
  });
}
