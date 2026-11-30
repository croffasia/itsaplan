import { useSyncExternalStore } from 'react';
import type { Column } from '@/lib/api/endpoints/columns';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { Project, ProjectDetail } from '@/lib/api/endpoints/projects';

// A card dropped on the All projects board where its own project has no such column:
// the move to a project of its team that has one, waiting for the person to confirm.
// Module state, as the checklist gate's: the board's drop handler opens it, and the
// Shell renders the dialog. A drop of several cards queues one move per card.
export interface ProjectMove {
  project: ProjectDetail;
  issue: Issue;
  targets: Project[];
  // The column it was dropped on, or null for a drop on the project's own group.
  column: Column | null;
}

let queue: ProjectMove[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function openProjectMove(move: ProjectMove) {
  queue = [...queue, move];
  emit();
}

export function closeProjectMove() {
  queue = queue.slice(1);
  emit();
}

export function useProjectMove(): ProjectMove | null {
  return useSyncExternalStore(
    subscribe,
    () => queue[0] ?? null,
    () => null,
  );
}
