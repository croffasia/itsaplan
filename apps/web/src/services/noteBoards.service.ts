import { useQuery } from '@tanstack/react-query';
import { getNoteBoard } from '@/lib/api/endpoints/noteBoards';
import { qk } from '@/services/queryKeys';

// One board with its canvas. Always refetched when opened so the canvas reflects
// the latest server state, even after edits on another device.
export function useNoteBoardQuery(projectKey: string | null, boardId: number | null) {
  return useQuery({
    queryKey: qk.noteBoard(projectKey ?? '', boardId ?? 0),
    queryFn: () => getNoteBoard(projectKey!, boardId!),
    enabled: projectKey != null && boardId != null,
    refetchOnMount: 'always',
  });
}
