import { useState } from 'react';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { getNoteBoard } from '@/lib/api/endpoints/noteBoards';
import { qk } from '@/services/queryKeys';

// React Flow reads the initial canvas once. Wait for saves from the last visit
// and the opening fetch, then keep the editor mounted through later saves.
export function useNoteBoardQuery(projectKey: string | null, boardId: number | null) {
  const queryKey = qk.noteBoard(projectKey ?? '', boardId ?? 0);
  const saving = useIsMutating({ mutationKey: queryKey }) > 0;
  const [opened, setOpened] = useState<{ projectKey: string; boardId: number } | null>(null);
  const active = projectKey != null && boardId != null;
  const opening = opened?.boardId !== boardId || opened?.projectKey !== projectKey;
  const { data, isError, error, isFetching, isFetchedAfterMount, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => getNoteBoard(projectKey!, boardId!, signal),
    enabled: active && (!opening || !saving),
    staleTime: 0,
  });
  if (opened !== null && (!active || opening)) setOpened(null);
  else if (active && opening && !saving && isFetchedAfterMount && !isFetching && !isError && data) {
    setOpened({ projectKey, boardId });
  }
  return { data: active && !opening ? data : undefined, isError, error, refetch };
}
