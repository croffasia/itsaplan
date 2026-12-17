import { useCallback, useEffect, useState } from 'react';

// Whether a collapsible section is open, remembered in localStorage under
// `storageKey`. A section the user never toggled keeps `defaultOpen`.
//
// The stored value is read in an effect, not in the state initializer: the
// initializer also runs during the server render, where there is no localStorage,
// and a client-only initial value would not match the server markup.
export function usePersistedOpen(storageKey: string, defaultOpen = true) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      setOpen(stored === null ? defaultOpen : stored !== 'closed');
    } catch {
      // Storage unavailable (private mode): the section keeps its default.
    }
  }, [storageKey, defaultOpen]);

  const toggle = useCallback(() => {
    setOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? 'open' : 'closed');
      } catch {
        // Ignore write failures (private mode / quota); the state still updates.
      }
      return next;
    });
  }, [storageKey]);

  return { open, toggle };
}

// Which groups of a section are closed, remembered in localStorage under
// `storageKey` as a list of group keys. A group starts open, so only the closed
// ones are stored. Read in an effect for the same reason as above.
export function usePersistedOpenGroups(storageKey: string) {
  const [closed, setClosed] = useState<string[]>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      setClosed(stored ? (JSON.parse(stored) as string[]) : []);
    } catch {
      // Storage unavailable or unreadable: every group stays open.
    }
  }, [storageKey]);

  const toggle = useCallback(
    (key: string) => {
      setClosed((prev) => {
        const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore write failures (private mode / quota); the state still updates.
        }
        return next;
      });
    },
    [storageKey],
  );

  const openAll = useCallback(() => {
    setClosed([]);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore write failures (private mode / quota); the state still updates.
    }
  }, [storageKey]);

  return { isOpen: (key: string) => !closed.includes(key), toggle, openAll };
}
