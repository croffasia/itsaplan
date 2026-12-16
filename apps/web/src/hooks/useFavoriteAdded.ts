import { useState } from 'react';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import type { FavoriteEntry } from '@/lib/api/endpoints/favorites';
import { useFavoritesQuery } from '@/services/favorites.service';
import { favoriteItems, hasNewFavorite } from '@/utils/favorites';

const idsOf = (entries: FavoriteEntry[]) => favoriteItems(entries).map((item) => item.id);

// Whether a favorite was added to the list of the workspace the page is in, from the moment it
// shows in the list until `seen` is called. Only an id the list has not shown in this workspace
// counts: a favorite put back after a failed removal or clear is not new. The first load of a
// list adds nothing, and neither does a switch to another workspace.
export function useFavoriteAdded() {
  const workspaceId = useCurrentWorkspace()?.id;
  const { data } = useFavoritesQuery();
  const [last, setLast] = useState(() => ({
    workspaceId,
    data,
    known: data ? new Set(idsOf(data)) : null,
  }));
  const [added, setAdded] = useState(false);

  if (last.workspaceId !== workspaceId || last.data !== data) {
    const known = last.workspaceId === workspaceId ? last.known : null;
    if (known && data && hasNewFavorite(known, data)) setAdded(true);
    setLast({
      workspaceId,
      data,
      known: data ? new Set([...(known ?? []), ...idsOf(data)]) : known,
    });
  }

  return { added, seen: () => setAdded(false) };
}
