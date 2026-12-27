import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import { useDndSensors } from '@/lib/dnd';
import { orderColumns } from '@/utils/project';
import DisplaySection from '@/components/layout/DisplaySection';
import DisplayStatusOrderRow from '@/components/layout/DisplayStatusOrderRow';

export default function DisplayStatusOrderSection({
  columns,
  statusOrder,
  onChange,
}: {
  columns: Column[];
  statusOrder: number[];
  onChange: (statusOrder: number[]) => void;
}) {
  const t = useTranslations('display');
  const sensors = useDndSensors();
  const ordered = orderColumns(columns, statusOrder);
  const isCustom = ordered.some((c, i) => c.id !== columns[i].id);

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = ordered.findIndex((c) => c.id === active.id);
    const to = ordered.findIndex((c) => c.id === over.id);
    if (from === -1 || to === -1) return;
    const next = arrayMove(ordered, from, to);
    const matchesDefault = next.every((c, i) => c.id === columns[i].id);
    onChange(matchesDefault ? [] : next.map((c) => c.id));
  }

  return (
    <DisplaySection
      title={t('sections.stateOrder')}
      hint={!isCustom ? t('rows.dragToReorder') : undefined}
      action={
        isCustom ? (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs leading-4 text-muted-foreground transition-colors hover:text-foreground"
          >
            {t('rows.resetOrder')}
          </button>
        ) : undefined
      }
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={ordered.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col">
            {ordered.map((column) => (
              <DisplayStatusOrderRow key={column.id} column={column} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </DisplaySection>
  );
}
