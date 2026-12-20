import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Copy, GripVertical, MoreHorizontal, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { WidgetInstance } from '@/utils/dashboardWidgets';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ScrollFade from '@/components/common/ScrollFade';
import { WidgetSettingsContext } from '../context/widgetSettings';
import { useWidgetText } from '../hooks/useWidgetText';

// A borderless widget section: a quiet header (title + edit affordances) over a
// hairline divider, then the body directly on the page. No card box — surfaces are
// separated by space and the header rule, per DESIGN.md. Widget settings live in a
// popover opened from the header, not inline in the body, so shrinking the widget's
// height never hides them. The `.widget-drag-handle` grip is react-grid-layout's
// drag handle; `movable` is off when the grid does not accept drags, and size is
// set from the corner instead (see WidgetGrid).
//
// A widget whose height follows its content (`autoHeight`) is as tall as what it holds and
// tells `onMeasure` its height as that changes, with whether a skeleton still stands in for
// its data. A fixed one scrolls what does not fit and fades at the edge past which there is
// more.
//
// A widget just added (`added`) scrolls into view as the grid puts it in place, which is a render
// after the one that adds it. The body reaches the settings through WidgetSettingsContext, so an
// empty one can offer them, and on a widget just added opens them at once.
export default function WidgetFrame({
  widget,
  editing,
  movable,
  isNew,
  added,
  settings,
  onRename,
  onDuplicate,
  onRemove,
  onMeasure,
  children,
}: {
  widget: WidgetInstance;
  editing: boolean;
  movable: boolean;
  isNew: boolean;
  added: boolean;
  settings?: ReactNode;
  onRename: (title: string) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onMeasure: (px: number, loading: boolean) => void;
  children: ReactNode;
}) {
  const t = useTranslations('dashboards');
  const defaultTitle = useWidgetText().label(widget.type);
  const title = widget.title || defaultTitle;
  const fit = widget.autoHeight === true;
  const ref = useRef<HTMLElement>(null);
  // Read through a ref: the observers are made once, while the callback closes over the layout.
  const onMeasureRef = useRef(onMeasure);
  onMeasureRef.current = onMeasure;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const offered = editing && settings != null;
  const fresh = added && !opened;
  const opener = useMemo(
    () =>
      offered
        ? {
            open: () => {
              setSettingsOpen(true);
              setOpened(true);
            },
            fresh,
          }
        : null,
    [offered, fresh],
  );

  useEffect(() => {
    if (added) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [added]);

  useEffect(() => {
    const section = ref.current;
    if (!fit || !section) return;
    const report = () =>
      onMeasureRef.current(
        section.getBoundingClientRect().height,
        section.querySelector('[data-slot="skeleton"]') != null,
      );
    const resized = new ResizeObserver(report);
    resized.observe(section);
    // A skeleton replaced by content of its own height resizes nothing.
    const changed = new MutationObserver(report);
    changed.observe(section, { childList: true, subtree: true });
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [fit]);

  return (
    <section
      ref={ref}
      data-widget-fit={fit || undefined}
      className={cn('flex scroll-m-8 flex-col', !fit && 'h-full')}
    >
      <header className="mb-4 flex items-center gap-2 border-b border-border/60 pb-2">
        {movable && (
          <button
            type="button"
            title={t('dragToMove')}
            className="widget-drag-handle -ms-1 cursor-grab touch-none text-subtle-foreground hover:text-foreground"
          >
            <GripVertical className="size-4" />
          </button>
        )}
        {editing ? (
          <input
            value={widget.title ?? ''}
            onChange={(e) => onRename(e.target.value)}
            placeholder={defaultTitle}
            aria-label={t('widgetName')}
            className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-sm font-semibold tracking-tight text-foreground outline-none placeholder:text-subtle-foreground focus:bg-accent/50"
          />
        ) : (
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight text-foreground">
            {title}
          </h3>
        )}
        {isNew && (
          <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[11px] font-semibold text-secondary-foreground">
            {t('addPanel.new')}
          </span>
        )}
        {offered && (
          <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                title={t('widgetSettings')}
                className="rounded p-0.5 text-subtle-foreground hover:text-foreground"
              >
                <SlidersHorizontal className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto max-w-[calc(100vw-2rem)] min-w-64 p-3">
              {settings}
            </PopoverContent>
          </Popover>
        )}
        {editing && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title={t('widgetOptions')}
                className="rounded p-0.5 text-subtle-foreground hover:text-foreground"
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onDuplicate}>
                <Copy />
                {t('duplicateWidget')}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                <Trash2 />
                {t('removeWidget')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      <WidgetSettingsContext.Provider value={opener}>
        {fit ? (
          <div>{children}</div>
        ) : (
          // The gutter is reserved whether or not the scrollbar is there: a widget that sizes
          // itself to this width would otherwise lose the room to the scrollbar, fit less,
          // become shorter, and take the scrollbar away again.
          <ScrollFade className="min-h-0 flex-1 [scrollbar-gutter:stable]">{children}</ScrollFade>
        )}
      </WidgetSettingsContext.Provider>
    </section>
  );
}
