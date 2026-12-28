import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import type { AnalyticsSource, PulseUnit } from '@/lib/api/endpoints/analytics';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Skeleton } from '@/components/ui/skeleton';
import { usePulseQuery } from '../../services/analytics.service';

// Green ramp for the four non-empty activity levels (GitHub-style). Empty cells
// use the theme `muted` surface instead of a bright gray, so they read as a quiet
// part of the theme (a touch lighter than the background) in light and dark.
const FILL_COLORS = ['#9be9a8', '#40c463', '#30a14e', '#216e39'];

// Per-unit heatmap geometry. `rows` cells stack per column (a day column is 24
// hours, a week column is 7 days, a week is one cell); cell/gap size the grid,
// maxColumns matches the server cap.
const GRID: Record<PulseUnit, { cell: number; gap: number; rows: number; maxColumns: number }> = {
  hour: { cell: 11, gap: 2, rows: 24, maxColumns: 140 },
  day: { cell: 15, gap: 3, rows: 7, maxColumns: 160 },
  week: { cell: 15, gap: 3, rows: 4, maxColumns: 130 },
};

// Fetch a few columns beyond what is drawn so the graph can grow from the data it
// has while a resize settles. Only the columns that fully fit are drawn (no
// horizontal scroll); the extra are held in reserve.
const COLUMN_BUFFER = 4;

// The grid animates a widget's width for 200 ms after it measures itself, and a
// window resize changes it on every frame: the fetch waits until the width has held
// this long, so it is sent once.
const SETTLE_MS = 150;

// Bucket a cell's count into 0..4 relative to the busiest cell in the window.
function level(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.ceil((count / max) * 4));
}

// An activity heatmap whose window auto-fits the widget width: the number of
// columns is derived from the available space, not a chosen date range. It draws
// exactly the columns that fully fit — no scrollbar. The bucket unit
// (hour/day/week) is a configured setting; hovering a cell shows its date and
// count. The server returns a zero-filled, preformatted series (see analytics
// store), so this component only measures width and lays cells out.
export default function PulseWidget({
  source,
  config,
}: {
  source: AnalyticsSource;
  config: WidgetConfig;
}) {
  const t = useTranslations('dashboards.pulse');
  const tDashboards = useTranslations('dashboards');
  const { data: session } = useSession();
  const scope = config.pulseScope ?? 'project';
  const unit = config.granularity ?? 'day';
  const geo = GRID[unit];
  const step = geo.cell + geo.gap;

  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured in whole pixels and applied on the next frame: the columns are laid out
  // from this width, and laying them out resizes the element again. Without the
  // rounding a sub-pixel width feeds back into itself, and without the frame the
  // observer and the render that follows it chain within one frame — which is the
  // update depth React gives up on.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let frame = 0;
    const ro = new ResizeObserver((entries) => {
      const measured = Math.floor(entries[0].contentRect.width);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(measured));
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  // Columns that fully fit the measured width (drawn), and a slightly larger fetch
  // count (reserve). Nothing is fetched before the first measurement.
  const fitColumns = width > 0 ? Math.max(1, Math.floor((width + geo.gap) / step)) : 0;
  const settledColumns = useDebouncedValue(fitColumns, SETTLE_MS);
  const fetchColumns =
    settledColumns > 0 ? Math.min(settledColumns + COLUMN_BUFFER, geo.maxColumns) : 0;

  const { data, isLoading } = usePulseQuery(source, unit, fetchColumns, scope, session?.user.id);

  const [tip, setTip] = useState<{ label: string; count: number; x: number; y: number } | null>(
    null,
  );

  // Draw the most recent `fitColumns` whole columns (the series ends at now); the
  // older reserve columns are fetched but not shown.
  const { cols, max, total, active } = useMemo(() => {
    const buckets = data ?? [];
    const drawColumns = Math.min(fitColumns || 0, Math.floor(buckets.length / geo.rows));
    const visible = drawColumns > 0 ? buckets.slice(buckets.length - drawColumns * geo.rows) : [];
    const chunks: { label: string; count: number }[][] = [];
    for (let i = 0; i < visible.length; i += geo.rows) chunks.push(visible.slice(i, i + geo.rows));
    let maxCount = 0;
    let activeCount = 0;
    let totalCount = 0;
    for (const b of visible) {
      maxCount = Math.max(maxCount, b.count);
      totalCount += b.count;
      if (b.count > 0) activeCount++;
    }
    return { cols: chunks, max: maxCount, total: totalCount, active: activeCount };
  }, [data, fitColumns, geo.rows]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {'projectIds' in source && scope === 'project'
          ? tDashboards('allProjects')
          : t(`scope.${scope}`)}{' '}
        · {t(`caption.${unit}`)}
      </p>

      {/* Full-width measuring wrapper; the grid draws only what fits (no scroll). Its
          height is the one the cells add up to, whatever is inside it: a widget that
          grew or shrank with the loading state would take the scrollbar of the frame
          around it away and back, and the width this measures with it. */}
      <div
        ref={containerRef}
        className="w-full overflow-hidden"
        style={{ height: geo.rows * geo.cell + (geo.rows - 1) * geo.gap }}
      >
        {isLoading || cols.length === 0 ? (
          <Skeleton className="size-full" />
        ) : (
          <div style={{ display: 'flex', gap: geo.gap }}>
            {cols.map((col, ci) => (
              <div key={ci} style={{ display: 'flex', flexDirection: 'column', gap: geo.gap }}>
                {col.map((cell, ri) => {
                  const lvl = level(cell.count, max);
                  return (
                    <span
                      key={ri}
                      onMouseEnter={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setTip({
                          label: cell.label,
                          count: cell.count,
                          x: r.left + r.width / 2,
                          y: r.top,
                        });
                      }}
                      onMouseLeave={() => setTip(null)}
                      className={cn('shrink-0 rounded-[3px]', lvl === 0 && 'bg-muted')}
                      style={{
                        width: geo.cell,
                        height: geo.cell,
                        backgroundColor: lvl === 0 ? undefined : FILL_COLORS[lvl - 1],
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>
          {t('events', { count: total })} · {t('active', { count: active })}
        </span>
        <span className="flex items-center gap-1">
          {t('less')}
          <span className="size-3 rounded-[2px] bg-muted" />
          {FILL_COLORS.map((c) => (
            <span key={c} className="size-3 rounded-[2px]" style={{ backgroundColor: c }} />
          ))}
          {t('more')}
        </span>
      </div>

      {/* Portaled to the body so it can never shift the widget's layout. */}
      {tip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
            style={{ left: tip.x, top: tip.y - 6 }}
          >
            <span className="font-medium">{tip.count}</span>{' '}
            <span className="text-muted-foreground">
              {t('eventNoun', { count: tip.count })} · {tip.label}
            </span>
          </div>,
          document.body,
        )}
    </div>
  );
}
