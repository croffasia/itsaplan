import { useEffect, useSyncExternalStore } from 'react';
import type { ChecklistGate } from '@/lib/api/endpoints/checklists';

// The refused move the checklist dialog is open for. Module state rather than React
// state: the global mutation error handler opens it, and it lives outside any
// component. `version` remounts the dialog when a retry is refused again, so it starts
// from the fresh refusal instead of the ticks of the last one. `onMoved` finishes a
// board drop once the issues are in the column: their lane and their place in it.
export interface OpenChecklistGate {
  gate: ChecklistGate;
  version: number;
  onMoved?: (ids: number[]) => void;
}

let current: OpenChecklistGate | null = null;
let version = 0;
// The columns of the project page that shows the dialog. A refusal for any other
// column, such as one of the project an issue was moved to, is toasted instead.
let shownColumns: ReadonlySet<number> = new Set();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Opens the dialog. Returns false when no mounted page can show it, so the caller can
// fall back to a toast.
export function openChecklistGate(gate: ChecklistGate, onMoved?: (ids: number[]) => void): boolean {
  if (!shownColumns.has(gate.columnId)) return false;
  version += 1;
  current = { gate, version, onMoved };
  emit();
  return true;
}

export function closeChecklistGate() {
  current = null;
  emit();
}

// For the one component that renders the dialog, with the columns of its project.
export function useChecklistGate(columns: { id: number }[]) {
  useEffect(() => {
    const shown = new Set(columns.map((column) => column.id));
    shownColumns = shown;
    return () => {
      if (shownColumns === shown) shownColumns = new Set();
    };
  }, [columns]);
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
