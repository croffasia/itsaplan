import { Fragment, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionPreviewBanner } from '@/cloud';
import type { WidgetType } from '@/utils/dashboardWidgets';
import { WIDGET_GROUP_ORDER, type WidgetKind } from '@/utils/dashboardWidgetKinds';
import { useExitOnEscape } from '@/hooks/useExitOnEscape';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useWidgetText } from '../hooks/useWidgetText';
import AddWidgetPanelFooter from './AddWidgetPanelFooter';
import AddWidgetPanelRow from './AddWidgetPanelRow';
import AddWidgetPanelSearch from './AddWidgetPanelSearch';

const ARROW_STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

const groupRank = (group: string) => {
  const at = WIDGET_GROUP_ORDER.indexOf(group);
  return at < 0 ? WIDGET_GROUP_ORDER.length : at;
};

// The widget catalog in a panel over the end side of the dashboard. A widget is clicked to go
// on top of the dashboard (`onAdd`), or dragged out onto the grid; while one is dragged
// (`dragging`) the panel fades out and lets the drag through, so the whole grid takes the drop.
// It lies over the grid rather than beside it: beside it, the grid would get narrow enough to
// switch to its two-column layout, which takes no drops. A narrow window gets that layout anyway
// (`droppable` false), and then the widgets are only clicked. Up and down arrows move between
// the search and the widgets.
// `kinds` are the widgets offered on this dashboard, one section per group under a heading that
// stays in view; a locked one is listed after the others of its group, and picking it opens
// under it the note on the edition that has it, one at a time.
// `addedTypes` lists the types added since the panel opened and still on the
// dashboard, oldest first; Undo removes the last one. Below md the panel covers the
// screen.
export default function AddWidgetPanel({
  kinds,
  addedTypes,
  dragging,
  droppable,
  onAdd,
  onDragStart,
  onDragEnd,
  onUndo,
  onClose,
}: {
  kinds: WidgetKind[];
  addedTypes: WidgetType[];
  dragging: boolean;
  droppable: boolean;
  onAdd: (kind: WidgetKind) => void;
  onDragStart: (kind: WidgetKind) => void;
  onDragEnd: () => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('dashboards');
  const tCommon = useTranslations('common');
  const text = useWidgetText();
  const [query, setQuery] = useState('');
  const [openLocked, setOpenLocked] = useState<WidgetType | null>(null);
  useExitOnEscape(onClose);

  const moveFocus = (e: KeyboardEvent<HTMLElement>) => {
    const step = ARROW_STEPS[e.key];
    if (!step) return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-panel-stop]')];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    const next = at < 0 ? undefined : stops[at + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  const groupKeys = [...new Set(kinds.map((kind) => kind.group))].sort(
    (a, b) => groupRank(a) - groupRank(b),
  );
  const q = query.trim().toLowerCase();
  const groups = groupKeys
    .map((key) => ({
      key,
      kinds: kinds
        .filter(
          (kind) =>
            kind.group === key &&
            (!q ||
              text.label(kind.type).toLowerCase().includes(q) ||
              text.description(kind.type).toLowerCase().includes(q)),
        )
        .sort((a, b) => Number(a.locked != null) - Number(b.locked != null)),
    }))
    .filter((g) => g.kinds.length > 0);

  return (
    <aside
      aria-labelledby="add-widgets-title"
      onKeyDown={moveFocus}
      className={cn(
        'fixed start-0 end-0 top-0 bottom-0 z-40 flex flex-col bg-card transition-opacity motion-reduce:transition-none md:absolute md:start-auto md:z-30 md:w-96 md:border-s md:shadow-xl',
        dragging && 'pointer-events-none opacity-0',
      )}
    >
      <div className="flex items-start gap-3 px-5 pt-5 pb-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 id="add-widgets-title" className="text-base font-semibold">
            {t('addPanel.title')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(droppable ? 'addPanel.description' : 'addPanel.descriptionClick')}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground hover:text-foreground"
          aria-label={tCommon('close')}
          title={tCommon('close')}
          onClick={onClose}
        >
          <X />
        </Button>
      </div>

      <AddWidgetPanelSearch query={query} onQueryChange={setQuery} />

      <div className="min-h-0 flex-1 scroll-pt-9 space-y-2 overflow-y-auto border-t px-3 pb-3">
        {groups.length === 0 && (
          <p className="px-2 py-6 text-sm text-muted-foreground">
            {t('noWidgetMatches', { query: query.trim() })}
          </p>
        )}
        {groups.map((g) => (
          <section key={g.key}>
            <h3 className="sticky top-0 z-10 -mx-3 flex h-9 items-center gap-1.5 bg-card px-5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {text.group(g.key)}
              <span className="font-normal tabular-nums">{g.kinds.length}</span>
            </h3>
            <div className="space-y-0.5">
              {g.kinds.map((kind) => (
                <Fragment key={kind.type}>
                  <AddWidgetPanelRow
                    kind={kind}
                    addedCount={addedTypes.filter((a) => a === kind.type).length}
                    open={openLocked === kind.type}
                    droppable={droppable}
                    onPick={() => {
                      if (!kind.locked) onAdd(kind);
                      else setOpenLocked(openLocked === kind.type ? null : kind.type);
                    }}
                    onDragStart={() => onDragStart(kind)}
                    onDragEnd={onDragEnd}
                  />
                  {kind.locked && openLocked === kind.type && (
                    <div className="px-2 pt-1 pb-2">
                      <SectionPreviewBanner
                        feature={kind.locked}
                        plan={kind.lockedPlan}
                        className="border-0 bg-muted/50 px-3 py-2.5"
                      />
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
          </section>
        ))}
      </div>

      <AddWidgetPanelFooter count={addedTypes.length} onUndo={onUndo} onClose={onClose} />
    </aside>
  );
}
