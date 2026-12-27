import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import type { Column } from '@/lib/api/endpoints/columns';
import { cn } from '@/lib/utils';
import StateIcon from '@/components/common/StateIcon';

export default function DisplayStatusOrderRow({ column }: { column: Column }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id,
  });
  const style = { transform: CSS.Translate.toString(transform), transition };
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'flex h-7 cursor-grab items-center gap-2 rounded-md px-2 text-sm text-foreground transition-colors select-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing',
        isDragging && 'opacity-40',
      )}
    >
      <GripVertical className="size-3.5 shrink-0 text-subtle-foreground" />
      <StateIcon stateType={column.stateType} color={column.color} className="size-3.5 shrink-0" />
      <span className="truncate" dir="auto">
        {column.name}
      </span>
    </div>
  );
}
