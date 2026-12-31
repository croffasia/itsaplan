import { Check, Lock, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';
import { cn } from '@/lib/utils';
import { useWidgetText } from '../hooks/useWidgetText';
import WidgetPreview from './WidgetPreview';

// One widget of the add panel: a click, Enter or Space picks it (`onPick`), which adds it on top
// of the dashboard, and a drag adds it where it is dropped. Once added it says how many times,
// so another click reads as another copy. A locked one is neither added nor dragged: picking it
// opens the note on the edition that has it (`open`). No row drags while the grid takes no drop
// (`droppable`). The row is no <button>: Firefox does not drag one.
export default function AddWidgetPanelRow({
  kind,
  addedCount,
  open,
  droppable,
  onPick,
  onDragStart,
  onDragEnd,
}: {
  kind: WidgetKind;
  addedCount: number;
  open: boolean;
  droppable: boolean;
  onPick: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const t = useTranslations('dashboards');
  const text = useWidgetText();
  const locked = kind.locked != null;
  const draggable = !locked && droppable;
  return (
    <div
      draggable={draggable}
      role="button"
      tabIndex={0}
      aria-expanded={locked ? open : undefined}
      data-panel-stop
      onClick={onPick}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onPick();
      }}
      onDragStart={(e) => {
        // Firefox starts a drag only when it carries data.
        e.dataTransfer.setData('text/plain', kind.type);
        e.dataTransfer.effectAllowed = 'copy';
        // The panel hides while a widget is dragged. Hiding it in this handler would
        // hide the row before the browser takes its picture for the drag image.
        window.setTimeout(onDragStart);
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'group flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
        draggable && 'active:cursor-grabbing',
        open && 'bg-muted/60',
      )}
    >
      <span className={cn('shrink-0', locked && 'opacity-60')}>
        <WidgetPreview>{kind.preview}</WidgetPreview>
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm font-medium', locked && 'text-muted-foreground')}>
          {text.label(kind.type)}
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground">
          {text.description(kind.type)}
        </span>
      </span>
      {locked ? (
        <Lock aria-label={t('lockedWidget')} className="size-4 shrink-0 text-muted-foreground" />
      ) : (
        <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-muted-foreground">
          {addedCount > 0 && (
            <span className="flex items-center gap-1">
              <Check className="size-3.5" />
              {t('addPanel.added', { count: addedCount })}
            </span>
          )}
          <Plus
            aria-hidden
            className="size-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </span>
      )}
    </div>
  );
}
