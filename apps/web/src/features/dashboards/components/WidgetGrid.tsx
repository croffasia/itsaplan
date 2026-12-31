import { useEffect, useMemo } from 'react';
import GridLayout, { useContainerWidth, verticalCompactor, type Layout } from 'react-grid-layout';
import { Direction } from 'radix-ui';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { cn } from '@/lib/utils';
import {
  COL_GAP,
  GRID_COLS,
  MIN_W,
  ROW_GAP,
  ROW_UNIT,
  rowsFor,
  STACK_COLS,
  STACK_WIDTH,
  stackLayout,
} from '@/utils/dashboardWidgets';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';
import type { LayoutEditor } from '../hooks/useLayoutEditor';
import WidgetFrame from './WidgetFrame';
import WidgetHeightSelect from './WidgetHeightSelect';
import WidgetUnavailable from './WidgetUnavailable';

// The dashboard body: a react-grid-layout board. Widgets are positioned and sized
// by (x, y, w, h); in edit mode they drag by the header handle and resize from the
// corner, with vertical compaction so short widgets stack to fill gaps. Drag and
// resize write back through editor.applyGrid; the layout persists on save.
//
// A widget whose height follows its content takes the rows its frame measures. While a skeleton
// stands in for its data it only grows, so it keeps the height it was saved with until the data
// comes. Dragging its height fixes it at the height it was dragged to.
//
// Below STACK_WIDTH the saved positions are replaced by a two-column layout
// derived from them (stackLayout), and dragging and resizing are off: what is
// stored is the desktop layout, and a drag on the derived one would overwrite it.
// `onStackedChange` is told of each switch, because the add panel offers a drag only while
// the grid takes the drop.
//
// `kinds` are the kinds of widget this build has, by type. `dropKind` is the widget being
// dragged in from the add panel: the grid shows where it would land at its default size and
// adds it on drop. `newIds` are the widgets added from the panel or copied from another; they
// carry a "New" badge. `lastAdded` is the latest of them: its outline flashes, and its frame
// scrolls to it and opens the settings it cannot do without.
export default function WidgetGrid({
  project,
  editor,
  kinds,
  editing,
  dropKind,
  newIds,
  lastAdded,
  onAdded,
  onStackedChange,
}: {
  project: ProjectDetail;
  editor: LayoutEditor;
  kinds: Map<string, WidgetKind>;
  editing: boolean;
  dropKind: WidgetKind | null;
  newIds: string[];
  lastAdded: string | null;
  onAdded: (id: string) => void;
  onStackedChange?: (stacked: boolean) => void;
}) {
  const direction = Direction.useDirection();
  const t = useTranslations('dashboards');
  // useContainerWidth starts at a sane default width and refines it after mount,
  // so the grid can render immediately — child charts always measure a nonzero
  // width instead of flashing empty on the first paint.
  const { width, containerRef } = useContainerWidth();
  const stacked = width < STACK_WIDTH;
  const movable = editing && !stacked;
  const dropSize = movable ? dropKind : null;
  useEffect(() => onStackedChange?.(stacked), [stacked, onStackedChange]);

  const layout = useMemo(
    () => (stacked ? stackLayout(editor.layout) : editor.layout),
    [stacked, editor.layout],
  );

  const rglLayout: Layout = useMemo(
    () =>
      layout.map((w) => ({
        i: w.id,
        x: w.x,
        y: w.y,
        w: w.w,
        h: w.h,
        minW: stacked ? 1 : MIN_W,
        minH: Math.min(kinds.get(w.type)?.minH ?? 2, w.autoHeight ? w.h : Infinity),
      })),
    [layout, stacked, kinds],
  );

  const empty = layout.length === 0;
  // While editing, an empty grid still renders: it is where a widget is dropped.
  if (empty && !movable) {
    return (
      <p className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">
        {t('noWidgets')}
      </p>
    );
  }

  return (
    // react-grid-layout places every widget at an absolute `left` and has no
    // right-to-left mode, so the grid itself keeps its direction. Each widget then
    // takes the page's back, since only the placing has to stay left to right.
    <div ref={containerRef} dir="ltr" className={cn('relative', dropSize && 'flex grow flex-col')}>
      {empty && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          {t('noWidgets')}
        </p>
      )}
      {width > 0 && (
        <GridLayout
          width={width}
          layout={rglLayout}
          gridConfig={{
            cols: stacked ? STACK_COLS : GRID_COLS,
            rowHeight: ROW_UNIT,
            margin: [COL_GAP, ROW_GAP],
            containerPadding: [0, 0],
          }}
          dragConfig={{ enabled: movable, handle: '.widget-drag-handle', threshold: 4 }}
          resizeConfig={{ enabled: movable, handles: ['se'] }}
          dropConfig={{
            enabled: dropSize != null,
            onDragOver: () => (dropSize ? { w: dropSize.w, h: dropSize.h } : false),
          }}
          compactor={verticalCompactor}
          onDragStop={(l) => editor.applyGrid(l)}
          onResizeStop={(l, before, after) =>
            editor.applyGrid(l, before && after && before.h !== after.h ? after.i : undefined)
          }
          onDrop={(l, item) => {
            if (dropKind && item) {
              onAdded(editor.dropWidget(dropKind, l, { x: item.x, y: item.y }));
            }
          }}
          className={cn(
            movable && 'rounded-lg outline-1 outline-border/50 outline-dashed',
            empty && 'min-h-40',
            // While a widget is dragged in, the grid reaches the bottom of the page, so a
            // drop below the last widget lands too. The widgets let the drag through to the
            // grid: in Firefox, react-grid-layout moves the drop placeholder only while the
            // grid element itself is under the pointer.
            dropSize && 'grow [&>*]:pointer-events-none',
          )}
        >
          {layout.map((widget) => {
            const kind = kinds.get(widget.type);
            const Body = kind?.locked ? undefined : kind?.Body;
            const Settings = Body && kind?.Settings;
            return (
              <div
                key={widget.id}
                dir={direction}
                className={cn('min-w-0 overflow-hidden', widget.id === lastAdded && 'widget-flash')}
              >
                <WidgetFrame
                  // A widget this build cannot show keeps its rows: its drawing has no height
                  // of its own to follow, and it has nothing to set.
                  widget={Body ? widget : { ...widget, autoHeight: undefined }}
                  editing={editing}
                  movable={movable}
                  isNew={newIds.includes(widget.id)}
                  added={widget.id === lastAdded}
                  settings={
                    editing && Body ? (
                      // Each setting is a WidgetSettingsField, a row of this grid; the line
                      // before the height is the first child, and hidden, when the widget's own
                      // settings render nothing.
                      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
                        {Settings && (kind.hasSettings?.(project) ?? true) && (
                          <Settings
                            widget={widget}
                            project={project}
                            onConfigChange={(config) => editor.updateWidget(widget.id, { config })}
                          />
                        )}
                        <div className="col-span-full my-1.5 border-t border-border/60 first:hidden" />
                        <WidgetHeightSelect
                          autoHeight={widget.autoHeight === true}
                          onChange={(fit) =>
                            editor.updateWidget(widget.id, { autoHeight: fit || undefined })
                          }
                        />
                      </div>
                    ) : undefined
                  }
                  onRename={(title) => editor.updateWidget(widget.id, { title })}
                  onDuplicate={() => {
                    const id = editor.duplicateWidget(widget.id);
                    if (id) onAdded(id);
                  }}
                  onRemove={() => editor.removeWidget(widget.id)}
                  onMeasure={(px, loading) => {
                    const rows = rowsFor(px);
                    if (!loading || rows > widget.h) editor.measure(widget.id, rows);
                  }}
                >
                  {Body ? (
                    <Body
                      widget={widget}
                      project={project}
                      onConfigChange={
                        editing ? (config) => editor.updateWidget(widget.id, { config }) : undefined
                      }
                    />
                  ) : (
                    <WidgetUnavailable
                      type={widget.type}
                      feature={kind?.locked}
                      plan={kind?.lockedPlan}
                    />
                  )}
                </WidgetFrame>
              </div>
            );
          })}
        </GridLayout>
      )}
    </div>
  );
}
