export type QuickAddDraft = { title: string; projectId?: number };

const storageKey = (boardId: number) => `quickAddProject:${boardId}`;

// This tab's picks, read first: the quick add creates in the project its row shows even when
// the browser refuses to store the pick.
const picks = new Map<number, number>();

// The project the person last picked for a quick add on a board, kept in this browser.
export function readQuickAddProject(boardId: number): number | null {
  if (typeof window === 'undefined') return null;
  const picked = picks.get(boardId);
  if (picked != null) return picked;
  try {
    const id = Number(localStorage.getItem(storageKey(boardId)));
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    // Storage unavailable (private mode): the board's first project is offered.
    return null;
  }
}

export function writeQuickAddProject(boardId: number, projectId: number) {
  picks.set(boardId, projectId);
  try {
    localStorage.setItem(storageKey(boardId), String(projectId));
  } catch {
    // Ignore write failures (private mode / quota): the pick holds until the page reloads.
  }
}

// Where a quick add creates among `targets`: the project last picked when it is one of
// them, otherwise the first.
export function quickAddTarget<T extends { project: { id: number } }>(
  targets: T[],
  pickedId: number | null,
): T | null {
  return targets.find((p) => p.project.id === pickedId) ?? targets[0] ?? null;
}
