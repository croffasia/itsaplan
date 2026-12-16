import { useRef, type ReactNode, type RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { TimelineRowSlot } from './TimelineRowSlot';

// Only the rows in and near the viewport are rendered: a project with thousands of
// issues otherwise renders every row on each change. A row can grow past its height,
// as an issue does with its subtask and link rows, so each rendered row is measured.
export function TimelineBoardRows<R>({
  rows,
  rowKey,
  rowHeight,
  scrollRef,
  renderRow,
}: {
  rows: R[];
  rowKey: (row: R) => string;
  rowHeight: (row: R) => number;
  scrollRef: RefObject<HTMLDivElement | null>;
  renderRow: (row: R) => ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => rowHeight(rows[index]),
    overscan: 10,
    // A scroll step renders in a normal React update, not in flushSync inside the
    // scroll event, which blocks every scroll event on a slow CPU.
    useFlushSync: false,
    getItemKey: (index) => rowKey(rows[index]),
    // The rows start below the sticky header.
    scrollMargin: listRef.current?.offsetTop ?? 0,
  });
  const scrollMargin = virtualizer.options.scrollMargin;

  return (
    <div ref={listRef} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((vi) => (
        <div
          key={vi.key}
          data-index={vi.index}
          ref={virtualizer.measureElement}
          className="absolute top-0 left-0 w-full"
          style={{ transform: `translateY(${vi.start - scrollMargin}px)` }}
        >
          <TimelineRowSlot
            row={rows[vi.index]}
            renderRow={renderRow as (row: unknown) => ReactNode}
          />
        </div>
      ))}
    </div>
  );
}
