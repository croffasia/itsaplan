import type { Board } from '@/lib/api/endpoints/boards';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';

// Who changes a board: a private one is its owner's, the only one who sees it; a shared
// one belongs to the owner and admins of its workspace. Mirrors the boards routes.
export function canManageBoard(board: Board, workspaces: WorkspaceSummary[]): boolean {
  return board.isPrivate || workspaces.some((w) => w.id === board.workspaceId && w.role != null);
}
