import type { FilterSet } from '@/utils/filters';
import type { SavedViewDisplay } from '@/utils/viewSettings';
import { request } from '@/lib/api/core/client';

// A board shows the work items of several projects of one workspace, listed under Home.
// It holds whole teams, with the projects they add later, and single projects. A private
// board is seen by its owner alone; a shared one by whoever reads one of its projects, who
// sees the issues of those projects only. `favorite` is per user: a pinned board is listed
// in the sidebar.
export interface Board {
  id: number;
  workspaceId: number;
  name: string;
  icon: string | null;
  filters: FilterSet;
  display: SavedViewDisplay;
  isPrivate: boolean;
  teamIds: number[];
  projectIds: number[];
  favorite: boolean;
  createdAt: string;
}

export interface NewBoardInput {
  name: string;
  icon?: string | null;
  filters?: FilterSet;
  // Any part of the display: the board's defaults fill what it leaves out.
  display?: Partial<SavedViewDisplay>;
  teamIds: number[];
  projectIds: number[];
  isPrivate?: boolean;
}

export type BoardPatch = Partial<NewBoardInput>;

export const listBoards = () => request<Board[]>('/boards');

export const createBoard = (input: NewBoardInput) =>
  request<Board>('/boards', { method: 'POST', body: JSON.stringify(input) });

export const updateBoard = (boardId: number, patch: BoardPatch) =>
  request<Board>(`/boards/${boardId}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteBoard = (boardId: number) =>
  request<void>(`/boards/${boardId}`, { method: 'DELETE' });

export const setBoardFavorite = (boardId: number, favorite: boolean) =>
  request<void>(`/boards/${boardId}/favorite`, { method: favorite ? 'PUT' : 'DELETE' });
