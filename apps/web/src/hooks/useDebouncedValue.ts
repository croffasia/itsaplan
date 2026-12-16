import { useEffect, useState } from 'react';

// Returns a copy of `value` that only updates after it has stayed unchanged for
// `delayMs`. Used to debounce a fast-changing input (a search box) before it
// drives a network request. `initial` is the copy before the first update; a value
// that arrives with the first keystroke passes it so that keystroke waits too.
export function useDebouncedValue<T>(value: T, delayMs: number, initial: T = value): T {
  const [debounced, setDebounced] = useState(initial);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}
