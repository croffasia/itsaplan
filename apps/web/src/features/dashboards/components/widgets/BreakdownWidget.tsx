import { Cell, Pie, PieChart } from 'recharts';
import { useFormatter, useTranslations } from 'next-intl';
import type { AnalyticsSource } from '@/lib/api/endpoints/analytics';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { BreakdownBy, WidgetConfig } from '@/utils/dashboardWidgets';
import { CHART_PALETTE } from '@/utils/chartSpec';
import { Skeleton } from '@/components/ui/skeleton';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { useBreakdownQuery } from '../../services/analytics.service';
import { largestGroups } from '../../utils/largestGroups';
import CycleWidgetCaption from './CycleWidgetCaption';
import WidgetEmpty from './WidgetEmpty';

// The dimensions the counts can be grouped by, in picker order. Their labels are
// messages under `dashboards.breakdown.by`.
export const BY_OPTIONS: BreakdownBy[] = ['status', 'priority', 'type', 'assignee', 'delegate'];

// Issue counts grouped by a chosen dimension, drawn as a donut. The dimension is a
// per-widget config choice, edited from the header settings popover (see
// BreakdownWidgetSettings) and persisted on save. With a `cycle` it counts that cycle's
// issues only. It shows the `limit` largest groups; the rest are one grey slice and row.
export default function BreakdownWidget({
  source,
  config,
  cycle,
}: {
  source: AnalyticsSource;
  config: WidgetConfig;
  cycle?: Cycle;
}) {
  const t = useTranslations('dashboards.breakdown');
  const tDashboards = useTranslations('dashboards');
  const format = useFormatter();
  const by = config.by ?? 'status';
  const { data, isLoading } = useBreakdownQuery(source, by, cycle?.id ?? null);
  // An empty status bucket is still a board column, so keep it; other dimensions drop zeros.
  const items = (data ?? []).filter((i) => by === 'status' || i.count > 0);
  const total = items.reduce((sum, i) => sum + i.count, 0);
  const { shown, rest } = largestGroups(items, config.limit ?? 10);
  const chartData = shown.map((i, idx) => ({
    name: i.label,
    value: i.count,
    // Status and type carry their entity color; the other dimensions fall back to
    // the shared chart palette.
    fill: i.color ?? CHART_PALETTE[idx % CHART_PALETTE.length],
  }));
  if (rest.length > 0) {
    chartData.push({
      name: tDashboards('more', { count: format.number(rest.length) }),
      value: rest.reduce((sum, i) => sum + i.count, 0),
      fill: 'var(--muted-foreground)',
    });
  }

  function chart() {
    if (isLoading) return <Skeleton className="mx-auto h-[160px] w-[160px] rounded-full" />;
    if (total === 0) {
      return <WidgetEmpty>{t('empty')}</WidgetEmpty>;
    }
    return (
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        {/* Recharts draws to absolute SVG coordinates and does not read the document
            direction, so a mirrored chart would put its slices and legend out of step
            with each other. The labels and the tooltip are still translated. */}
        <ChartContainer dir="ltr" config={{}} className="aspect-square h-[160px]">
          <PieChart>
            <ChartTooltip
              isAnimationActive={false}
              content={<ChartTooltipContent nameKey="name" />}
            />
            <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={45} strokeWidth={2}>
              {chartData.map((d, i) => (
                <Cell key={i} fill={d.fill} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <ul className="min-w-0 flex-1 space-y-1 text-sm">
          {chartData.map((d, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: d.fill }} />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              <span className="text-muted-foreground tabular-nums">{d.value}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {cycle ? (
        <CycleWidgetCaption cycle={cycle} lead={t(`caption.${by}`)} />
      ) : (
        <p className="text-xs text-muted-foreground">{t(`caption.${by}`)}</p>
      )}
      {chart()}
    </div>
  );
}
