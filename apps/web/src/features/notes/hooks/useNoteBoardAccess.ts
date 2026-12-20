import type { NoteBoard } from '@/lib/api/endpoints/noteBoards';
import { useSession } from '@/lib/auth-client';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';

// What the current user may do with one board and its notes. An archived project is read-only
// until it is restored. Changing who sees a board is limited to its creator (the API enforces
// the same rule), so a board with no recorded creator can never be hidden from the project.
export function useNoteBoardAccess(board: NoteBoard | null | undefined) {
  const { can } = usePermissions();
  const { project } = useShell();
  const { data: session } = useSession();
  const open = !project?.project.archivedAt;
  const canEdit = open && can('note_boards', 'edit');
  const isCreator = board?.createdByUserId != null && board.createdByUserId === session?.user.id;
  return {
    canEdit,
    canChangeVisibility: canEdit && isCreator,
    canCreateIssue: open && can('work_items', 'create'),
  };
}
