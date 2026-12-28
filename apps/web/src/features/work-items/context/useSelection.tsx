'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { isTypingTarget } from '@/utils/hotkeys';
import { useHotkeyMatch } from '@/context/useHotkeys';

// Window event that selects every selectable issue of the mounted layout. The
// command palette lives in the shell, outside the provider, so it triggers
// select-all by dispatching this event; the provider listens for it only while a
// layout is shown.
const BOARD_SELECT_ALL_EVENT = 'board:select-all';

type SelectedIds = ReadonlySet<number>;

const NONE: SelectedIds = new Set();

// Multi-select state for a board layout: the set of selected issue ids plus the
// operations the group headers, cards, rows and bulk-action bar use to change it.
// Selection mode is simply "at least one issue selected" — there is no separate
// on/off flag. Kept outside React state, so selecting one card renders that card and not
// every card of the layout: a component reads the part it shows with useSelected.
function createSelection() {
  let selected = NONE;
  const listeners = new Set<() => void>();
  const set = (next: SelectedIds) => {
    if (next.size === 0 && selected.size === 0) return;
    selected = next;
    for (const listener of listeners) listener();
  };
  return {
    current: () => selected,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    toggle: (id: number) => {
      const next = new Set(selected);
      if (!next.delete(id)) next.add(id);
      set(next);
    },
    add: (ids: Iterable<number>) => set(new Set([...selected, ...ids])),
    remove: (ids: number[]) => {
      const next = new Set(selected);
      for (const id of ids) next.delete(id);
      set(next);
    },
    keepOnly: (validIds: SelectedIds) => {
      const next = [...selected].filter((id) => validIds.has(id));
      if (next.length < selected.size) set(new Set(next));
    },
    clear: () => set(NONE),
  };
}

type Selection = ReturnType<typeof createSelection>;

const SelectionContext = createContext<Selection | null>(null);

// Holds the selection for one layout instance. `validIds` are the ids it lets the
// user select; ids that leave them (deleted, archived, filtered out) are pruned so
// the count and bulk actions never target issues no longer shown.
export function SelectionProvider({
  validIds,
  children,
}: {
  validIds: Set<number>;
  children: ReactNode;
}) {
  const [selection] = useState(createSelection);
  const matches = useHotkeyMatch();

  // Latest selectable ids, read by the keyboard/event handlers without re-binding them.
  const validIdsRef = useRef(validIds);
  useEffect(() => {
    validIdsRef.current = validIds;
    selection.keepOnly(validIds);
  }, [selection, validIds]);

  // Escape clears; the select-all shortcut takes every selectable issue (unless a
  // text field is focused, or nothing is selectable, as on a read-only share: the
  // browser then selects the page text as usual); the command palette's "Select all" dispatches
  // BOARD_SELECT_ALL_EVENT. The listeners live for the provider's lifetime, so the
  // shortcut is active only while a layout is shown. The combination itself comes
  // from the shared hotkey map.
  useEffect(() => {
    const selectAll = () => selection.add(validIdsRef.current);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        selection.clear();
        return;
      }
      if (matches(e, 'board.select-all')) {
        if (isTypingTarget(document.activeElement) || validIdsRef.current.size === 0) return;
        e.preventDefault();
        selectAll();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(BOARD_SELECT_ALL_EVENT, selectAll);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(BOARD_SELECT_ALL_EVENT, selectAll);
    };
  }, [selection, matches]);

  return <SelectionContext.Provider value={selection}>{children}</SelectionContext.Provider>;
}

// The operations on the selection. The component does not render again when the selection
// changes: what it shows of it comes from useSelected.
export function useSelection(): Selection {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error('useSelection must be used within a SelectionProvider');
  return ctx;
}

// What `read` takes from the selected ids. The component renders again only when that
// changes, so `read` returns a primitive or the set itself.
export function useSelected<T>(read: (ids: SelectedIds) => T): T {
  const { subscribe, current } = useSelection();
  const snapshot = () => read(current());
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
