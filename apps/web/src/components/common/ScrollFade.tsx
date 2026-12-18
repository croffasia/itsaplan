import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const FADE = '2rem';

// The mask that fades the edges past which there is more to scroll to: the top and the bottom,
// or the inline start and end.
function fadeMask(axis: 'x' | 'y', start: boolean, end: boolean): string | undefined {
  if (!start && !end) return undefined;
  const direction = axis === 'y' ? 'to bottom' : 'var(--to-inline-end)';
  const from = start ? `transparent, #000 ${FADE}` : '#000';
  const to = end ? `#000 calc(100% - ${FADE}), transparent` : '#000';
  return `linear-gradient(${direction}, ${from}, ${to})`;
}

// A box that scrolls on one axis and fades at an edge while there is more past it, so it is
// plain that the content goes on. `className` sizes it.
export default function ScrollFade({
  axis = 'y',
  className,
  children,
}: {
  axis?: 'x' | 'y';
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const update = () => {
      // Right to left, scrollLeft runs from 0 down to negative values.
      const offset = Math.abs(axis === 'y' ? box.scrollTop : box.scrollLeft);
      const room =
        axis === 'y' ? box.scrollHeight - box.clientHeight : box.scrollWidth - box.clientWidth;
      const next = { start: offset > 1, end: room - offset > 1 };
      setMore((was) => (was.start === next.start && was.end === next.end ? was : next));
    };
    update();
    const resized = new ResizeObserver(update);
    resized.observe(box);
    const changed = new MutationObserver(update);
    changed.observe(box, { childList: true, subtree: true, characterData: true });
    box.addEventListener('scroll', update, { passive: true });
    return () => {
      resized.disconnect();
      changed.disconnect();
      box.removeEventListener('scroll', update);
    };
  }, [axis]);

  const mask = fadeMask(axis, more.start, more.end);
  return (
    <div
      ref={ref}
      className={cn(axis === 'y' ? 'overflow-y-auto' : 'overflow-x-auto', className)}
      style={mask ? { maskImage: mask } : undefined}
    >
      {children}
    </div>
  );
}
