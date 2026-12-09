import type { ReactNode, RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { FlatItem } from '../../utils/table';
import { TableVirtualItem } from './TableVirtualItem';

function itemKey(item: FlatItem): string {
  if (item.kind === 'header') return `h${item.group.key}`;
  if (item.kind === 'subheader') return `s${item.dropKey}`;
  if (item.kind === 'add') return `a${item.dropKey}`;
  return `r${item.issue.id}`;
}

// The rows on screen. The virtualizer is held here, not in the table, so a scroll step
// re-renders this list and the rows that come into view, not the table above it.
export function TableVirtualBody({
  scrollRef,
  items,
  minWidth,
  render,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  items: FlatItem[];
  minWidth: number;
  render: (item: FlatItem) => ReactNode;
}) {
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 12,
    // A scroll step renders in a normal React update, not in flushSync inside the
    // scroll event, which blocks every scroll event on a slow CPU.
    useFlushSync: false,
    getItemKey: (index) => itemKey(items[index]),
  });

  return (
    <div
      style={{
        height: virtualizer.getTotalSize(),
        position: 'relative',
        width: '100%',
        minWidth,
      }}
    >
      {virtualizer.getVirtualItems().map((vi) => (
        <div
          key={vi.key}
          data-index={vi.index}
          ref={virtualizer.measureElement}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            transform: `translateY(${vi.start}px)`,
          }}
        >
          <TableVirtualItem item={items[vi.index]} render={render} />
        </div>
      ))}
    </div>
  );
}
