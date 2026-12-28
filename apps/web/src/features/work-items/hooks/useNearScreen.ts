import { useLayoutEffect, useState, type RefObject } from 'react';

// Whether an element of a row that scrolls sideways is on screen or within `margin` pixels
// of it. The row is the element's parent. Measured once before the first paint, so an
// element on screen is never drawn as off screen, then followed with an observer.
export function useNearScreen(ref: RefObject<HTMLElement | null>, margin: number): boolean {
  const [near, setNear] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    const row = element?.closest('[data-board-row]') ?? element?.parentElement;
    if (!element || !row) return;
    const own = element.getBoundingClientRect();
    const shown = row.getBoundingClientRect();
    setNear(own.right > shown.left - margin && own.left < shown.right + margin);
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: row,
      rootMargin: `0px ${margin}px`,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, margin]);
  return near;
}
