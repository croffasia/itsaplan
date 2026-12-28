import { useRef } from 'react';
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import { useDndSensors } from '@/lib/dnd';
import { orderColumns } from '@/utils/project';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import DisplayStatusOrderRow from '@/components/layout/DisplayStatusOrderRow';

export default function DisplayStatusOrderPopover({
  columns,
  statusOrder,
  onChange,
}: {
  columns: Column[];
  statusOrder: number[];
  onChange: (statusOrder: number[]) => void;
}) {
  const t = useTranslations('display.rows');
  const draggingRef = useRef(false);
  const sensors = useDndSensors();
  const ordered = orderColumns(columns, statusOrder);
  const isCustom = ordered.some((c, i) => c.id !== columns[i].id);

  function handleDragEnd(e: DragEndEvent) {
    draggingRef.current = false;
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = ordered.findIndex((c) => c.id === active.id);
    const to = ordered.findIndex((c) => c.id === over.id);
    if (from === -1 || to === -1) return;
    const next = arrayMove(ordered, from, to);
    const matchesDefault = next.every((c, i) => c.id === columns[i].id);
    onChange(matchesDefault ? [] : next.map((c) => c.id));
  }

  // Keep the popover open when a drag moves outside its bounds or is canceled with Escape.
  const preventWhileDragging = (e: Event) => {
    if (draggingRef.current) e.preventDefault();
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-7 w-fit items-center gap-1 rounded-md bg-transparent px-2 text-sm font-medium whitespace-nowrap text-foreground transition-[color,box-shadow] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent"
        >
          <span>{isCustom ? t('stateOrderCustom') : t('stateOrderDefault')}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-56 p-1"
        onInteractOutside={preventWhileDragging}
        onEscapeKeyDown={preventWhileDragging}
      >
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={() => {
            draggingRef.current = true;
          }}
          onDragCancel={() => {
            draggingRef.current = false;
          }}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={ordered.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <div className="flex max-h-72 flex-col overflow-y-auto">
              {ordered.map((column) => (
                <DisplayStatusOrderRow key={column.id} column={column} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
        {isCustom && (
          <>
            <div className="-mx-1 my-1 h-px bg-border" />
            <button
              type="button"
              onClick={() => onChange([])}
              className="flex h-7 w-full items-center rounded-md px-2 text-start text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {t('resetOrder')}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
