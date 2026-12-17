import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

// One sticky note on the canvas. body is markdown (may contain task-list items).
// color keys a background swatch defined by the UI. Declared as a type alias (not
// an interface) so it carries an implicit index signature and satisfies React
// Flow's Node data constraint (Record<string, unknown>).
export type NoteSticker = {
  title: string;
  body: string;
  color: string;
};

// A React Flow node holding a sticker. Kept structurally compatible with React
// Flow's Node so the canvas can use it directly.
export interface NoteNode {
  id: string;
  type: 'sticker';
  position: { x: number; y: number };
  width?: number;
  height?: number;
  data: NoteSticker;
}

// A connection between two stickers (React Flow edge).
export interface NoteEdge {
  id: string;
  source: string;
  target: string;
}

// The board canvas, stored verbatim as jsonb on the server.
export interface NoteCanvas {
  nodes: NoteNode[];
  edges: NoteEdge[];
}

// Who sees a board: every project member, its creator alone, or its creator plus
// the members granted access.
export type NoteBoardVisibility = 'public' | 'private' | 'restricted';

export interface NoteBoard {
  id: number;
  projectId: number;
  // null for a public board; a user id for a private or restricted one.
  ownerUserId: string | null;
  // Only the creator can change who sees the board.
  createdByUserId: string | null;
  visibility: NoteBoardVisibility;
  // The members granted access besides the creator (a restricted board).
  memberIds: string[];
  name: string;
  canvas: NoteCanvas;
  createdAt: string;
  updatedAt: string;
}

export interface NewNoteBoardInput {
  name: string;
  visibility?: Exclude<NoteBoardVisibility, 'restricted'>;
  canvas?: NoteCanvas;
}

export interface NoteBoardPatch {
  name?: string;
  canvas?: NoteCanvas;
  visibility?: NoteBoardVisibility;
  // Replaces the granted members as a whole; only on a restricted board.
  memberIds?: string[];
}

// Someone a restricted board can be shared with. `canAccess` false means their
// role cannot read notes at all, so the API rejects granting them access.
export interface NoteBoardAccessCandidate {
  userId: string;
  name: string;
  image: string | null;
  kind: 'member' | 'agent';
  canAccess: boolean;
}

// A board's own ops are project-scoped (a board that is not public is filtered to who may see
// it server-side), so they take projectKey plus the board id. A single board carries its canvas.

export const getNoteBoard = (projectKey: string, boardId: number, signal?: AbortSignal) =>
  request<NoteBoard>(`/projects/${encodeURIComponent(projectKey)}/note-boards/${boardId}`, {
    signal,
  });

export const listNoteBoardAccessCandidates = (projectKey: string) =>
  request<NoteBoardAccessCandidate[]>(
    `/projects/${encodeURIComponent(projectKey)}/note-boards/access-candidates`,
  );

export const createNoteBoard = (projectKey: string, input: NewNoteBoardInput) =>
  request<NoteBoard>(`/projects/${encodeURIComponent(projectKey)}/note-boards`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateNoteBoard = (projectKey: string, boardId: number, patch: NoteBoardPatch) =>
  request<NoteBoard>(`/projects/${encodeURIComponent(projectKey)}/note-boards/${boardId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteNoteBoard = (projectKey: string, boardId: number) =>
  request<void>(`/projects/${encodeURIComponent(projectKey)}/note-boards/${boardId}`, {
    method: 'DELETE',
  });

export interface NoteBoardCreator {
  id: string;
  name: string;
  image: string | null;
}

// A row of a Notes list, with what the caller may do with the board.
export interface NoteBoardListItem {
  id: number;
  projectId: number;
  name: string;
  visibility: NoteBoardVisibility;
  creator: NoteBoardCreator | null;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

export type NoteBoardListSort = 'name' | 'team' | 'project' | 'createdBy' | 'updated';

export interface NoteBoardListFilters {
  search: string;
  visibility: string[];
  createdBy: string[];
  sort: NoteBoardListSort;
  dir: 'asc' | 'desc';
}

// One page of the boards of several projects: those with notes on whose notes the caller reads.
export const listProjectsNoteBoards = (
  ids: number[],
  params: PageParams,
  { search, visibility, createdBy, sort, dir }: NoteBoardListFilters,
) =>
  request<Page<NoteBoardListItem>>(
    `/projects/note-boards${pageQuery(params, {
      ids: ids.join(','),
      search,
      visibility: visibility.join(','),
      createdBy: createdBy.join(','),
      sort,
      dir,
    })}`,
  );

// Who created a board the caller sees in these projects.
export const listNoteBoardCreatorOptions = (ids: number[]) =>
  request<NoteBoardCreator[]>(`/projects/note-boards/creators/options?ids=${ids.join(',')}`);

// The ids of the projects among these that the caller may create a board in.
export const listNoteBoardProjectOptions = (ids: number[]) =>
  request<number[]>(`/projects/note-boards/projects/options?ids=${ids.join(',')}`);
