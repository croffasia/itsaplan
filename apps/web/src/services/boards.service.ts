import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createBoard,
  deleteBoard,
  listBoards,
  setBoardFavorite,
  updateBoard,
  type Board,
  type BoardPatch,
  type NewBoardInput,
} from '@/lib/api/endpoints/boards';
import { normalizeView, withCreatedTab } from '@/services/views.service';
import { qk } from '@/services/queryKeys';
import { BOARD_SETTINGS } from '@/utils/viewSettings';

// As stored, a board's display holds any part of the settings. The board's own defaults
// fill what it leaves out, then normalizeView fills the rest.
function normalizeBoard(board: Board): Board {
  return normalizeView({ ...board, display: { ...BOARD_SETTINGS, ...board.display } });
}

export function useBoardsQuery(enabled = true) {
  return useQuery({
    queryKey: qk.boards,
    queryFn: listBoards,
    enabled,
    select: (rows) => rows.map(normalizeBoard),
  });
}

export function useCreateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewBoardInput) => createBoard(input),
    onSuccess: (created) => {
      qc.setQueryData<Board[]>(qk.boards, (rows) => withCreatedTab(rows, created));
      void qc.invalidateQueries({ queryKey: qk.boards });
    },
  });
}

export function useUpdateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: BoardPatch }) => updateBoard(id, patch),
    onSuccess: (saved) => {
      // Reopening the editor before the list refreshes must start from the saved filters.
      qc.setQueryData<Board[]>(qk.boards, (rows) =>
        rows?.map((row) => (row.id === saved.id ? saved : row)),
      );
      void qc.invalidateQueries({ queryKey: qk.boards });
    },
  });
}

export function useDeleteBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteBoard(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.boards }),
  });
}

export function useSetBoardFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: number; favorite: boolean }) =>
      setBoardFavorite(id, favorite),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.boards });
      void qc.invalidateQueries({ queryKey: qk.anyFavorites });
    },
  });
}
