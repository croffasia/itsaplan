import { homeNotePath, notePath } from '@/utils/paths';

// A board's page, under Home or in its project, wherever the list it is picked from is.
export const noteBoardPath = (ws: string, home: boolean, projectRef: string, boardId: number) =>
  home ? homeNotePath(ws, projectRef, boardId) : notePath(ws, projectRef, boardId);
