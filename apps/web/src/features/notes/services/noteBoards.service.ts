import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PageParams } from '@/lib/api/core/paging';
import {
  type NewNoteBoardInput,
  type NoteBoard,
  type NoteBoardListFilters,
  type NoteBoardVisibility,
  type NoteCanvas,
  listNoteBoardCreatorOptions,
  listNoteBoardProjectOptions,
  listProjectsNoteBoards,
  listNoteBoardAccessCandidates,
  createNoteBoard,
  updateNoteBoard,
  deleteNoteBoard,
} from '@/lib/api/endpoints/noteBoards';
import { qk } from '@/services/queryKeys';

// Refetch the Notes lists, never an open board's canvas: a refetch of the canvas would clobber
// the edits being made on it.
function invalidateLists(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: qk.projectsNoteBoardsAll() });
}

// One page of a Notes list. The page shown stays until the next one arrives, so a search or a
// page change does not flash the skeleton.
export function useProjectsNoteBoardsQuery(
  projectIds: number[],
  params: PageParams,
  filters: NoteBoardListFilters,
  enabled: boolean,
) {
  return useQuery({
    queryKey: qk.projectsNoteBoards(projectIds, { ...params, ...filters }),
    queryFn: () => listProjectsNoteBoards(projectIds, params, filters),
    enabled: enabled && projectIds.length > 0,
    placeholderData: keepPreviousData,
  });
}

// Everyone who created a board in these projects, for the list's "Created by" filter.
export function useNoteBoardCreatorOptions(projectIds: number[], enabled: boolean) {
  return useQuery({
    queryKey: qk.noteBoardCreatorOptions(projectIds),
    queryFn: () => listNoteBoardCreatorOptions(projectIds),
    enabled: enabled && projectIds.length > 0,
  });
}

// The projects among these where the user may create a board.
export function useNoteBoardProjectOptions(projectIds: number[], enabled: boolean) {
  return useQuery({
    queryKey: qk.noteBoardProjectOptions(projectIds),
    queryFn: () => listNoteBoardProjectOptions(projectIds),
    enabled: enabled && projectIds.length > 0,
  });
}

// Who a restricted board can be shared with: the project's members and agents,
// each with whether their role can read notes at all. Only the access picker needs
// it, so it is a query of its own rather than part of the board payload.
export function useNoteBoardAccessCandidates(projectKey: string | null) {
  return useQuery({
    queryKey: qk.noteBoardAccessCandidates(projectKey ?? ''),
    queryFn: () => listNoteBoardAccessCandidates(projectKey!),
    enabled: projectKey != null,
  });
}

export function useCreateNoteBoard(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewNoteBoardInput) => createNoteBoard(projectKey!, input),
    onSuccess: () => invalidateLists(qc),
  });
}

// Renaming changes the lists, so refetch them, and write the new name into the open board's
// cache.
export function useRenameNoteBoard(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, name }: { boardId: number; name: string }) =>
      updateNoteBoard(projectKey!, boardId, { name }),
    onSuccess: (updated) => {
      if (!projectKey) return;
      qc.setQueryData<NoteBoard>(qk.noteBoard(projectKey, updated.id), updated);
      invalidateLists(qc);
    },
  });
}

// Change who sees a board: public, private, or restricted to the members in
// memberIds. The Notes lists show and filter by it, so refetch them.
export function useSetNoteBoardVisibility(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      boardId,
      visibility,
      memberIds,
    }: {
      boardId: number;
      visibility: NoteBoardVisibility;
      memberIds?: string[];
    }) => updateNoteBoard(projectKey!, boardId, { visibility, memberIds }),
    onSuccess: (updated) => {
      if (!projectKey) return;
      qc.setQueryData<NoteBoard>(qk.noteBoard(projectKey, updated.id), updated);
      invalidateLists(qc);
    },
  });
}

export function useDeleteNoteBoard(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (boardId: number) => deleteNoteBoard(projectKey!, boardId),
    onSuccess: (_res, boardId) => {
      if (!projectKey) return;
      qc.removeQueries({ queryKey: qk.noteBoard(projectKey, boardId) });
      invalidateLists(qc);
    },
  });
}

// Persist the canvas without refetching the board: the editor holds the live canvas, so a
// refetch would clobber unsaved edits. The saved canvas is written back into the
// board's cache so a later remount reads the current state.
export function useSaveNoteCanvas(projectKey: string, boardId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: qk.noteBoard(projectKey, boardId),
    scope: { id: `note-canvas-${projectKey}-${boardId}` },
    mutationFn: (canvas: NoteCanvas) => updateNoteBoard(projectKey, boardId, { canvas }),
    onSuccess: (updated) => {
      qc.setQueryData<NoteBoard>(qk.noteBoard(projectKey, updated.id), updated);
      // The Notes lists order by the time a board was updated.
      invalidateLists(qc);
    },
  });
}
