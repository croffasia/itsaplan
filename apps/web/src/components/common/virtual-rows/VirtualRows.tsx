import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { cn } from '@/lib/utils';
import { headersOver, sectionEnd, type PinnedRow } from '@/utils/pinnedRows';
import { VirtualRowSlot } from './VirtualRowSlot';

// Only the rows in and near the viewport are rendered: a project with thousands of
// issues otherwise renders every row on each change. A row can grow past its height,
// as an issue does with its subtask and link rows, so each rendered row is measured.
// A row `pinnedRow` names stays at the top of the scroll area, `pinnedTop` px down, until the
// rows under it have scrolled by.
export function VirtualRows<R>({
  rows,
  rowKey,
  rowHeight,
  overscan = 12,
  pinnedRow,
  pinnedTop,
  scrollRef,
  renderRow,
}: {
  rows: R[];
  rowKey: (row: R) => string;
  rowHeight: (row: R) => number;
  // How many rows past the viewport are rendered on each side; fewer when a row is heavy.
  overscan?: number;
  pinnedRow?: (row: R) => PinnedRow | null;
  pinnedTop: number;
  // The scroll area. It, or a wrapper of all it holds, is positioned.
  scrollRef: RefObject<HTMLDivElement | null>;
  renderRow: (row: R) => ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // The parent's scrollRef is set after the effects here run, so a second render picks it up.
  const [, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);
  const pinned = rows.map((row) => pinnedRow?.(row) ?? null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => rowHeight(rows[index]),
    overscan,
    // A scroll step renders in a normal React update, not in flushSync inside the
    // scroll event, which blocks every scroll event on a slow CPU.
    useFlushSync: false,
    getItemKey: (index) => rowKey(rows[index]),
    // The rows start below the sticky header.
    scrollMargin: listRef.current?.offsetTop ?? 0,
    rangeExtractor: (range) => {
      const shown = defaultRangeExtractor(range);
      const above = headersOver(pinned, range.startIndex).filter((index) => index < shown[0]);
      return [...above, ...shown];
    },
  });
  const scrollMargin = virtualizer.options.scrollMargin;
  const totalSize = virtualizer.getTotalSize();
  const items = virtualizer.getVirtualItems();
  const measured = virtualizer.measurementsCache;

  const stickyTop = (index: number) => {
    const { level, gap } = pinned[index]!;
    const group = level === 1 ? headersOver(pinned, index)[0] : index;
    return pinnedTop - gap + (group < index ? measured[group].size : 0);
  };

  const sectionBottom = (index: number) =>
    measured[sectionEnd(pinned, index)]?.start ?? totalSize + scrollMargin;

  // Folding a group from its pinned header takes the rows away from above the view. The list
  // scrolls back to the header's own place, so it stays under the pointer. A group that ended
  // above the view and lost its rows moves nothing.
  const openBottoms = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const isOpen = (index: number) => sectionEnd(pinned, index) > index + 1;
    const folded = pinned.findIndex((header, index) => {
      const bottom = header && !isOpen(index) && openBottoms.current.get(rowKey(rows[index]));
      return bottom && el && bottom > el.scrollTop + pinnedTop;
    });
    if (el && folded >= 0) {
      el.scrollTop = Math.min(el.scrollTop, measured[folded].start - stickyTop(folded));
    }
    openBottoms.current = new Map(
      items
        .filter(({ index }) => pinned[index] && isOpen(index))
        .map(({ index }) => [rowKey(rows[index]), sectionBottom(index)]),
    );
  });

  return (
    <div ref={listRef} className="relative" style={{ height: totalSize }}>
      {items.map((vi) => {
        const slot = (
          <VirtualRowSlot
            row={rows[vi.index]}
            renderRow={renderRow as (row: unknown) => ReactNode}
          />
        );
        const header = pinned[vi.index];
        if (!header) {
          return (
            <div
              key={vi.key}
              data-index={vi.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${vi.start - scrollMargin}px)` }}
            >
              {slot}
            </div>
          );
        }
        // As tall as the header and its rows together, so the next header pushes this one out.
        return (
          <div
            key={vi.key}
            className="pointer-events-none absolute left-0 w-full"
            style={{ top: vi.start - scrollMargin, height: sectionBottom(vi.index) - vi.start }}
          >
            <div
              data-index={vi.index}
              data-pinned-row=""
              ref={virtualizer.measureElement}
              className={cn(
                'pointer-events-auto sticky bg-background',
                header.level === 0 ? 'z-6' : 'z-5',
              )}
              style={{ top: stickyTop(vi.index) }}
            >
              {slot}
            </div>
          </div>
        );
      })}
    </div>
  );
}
