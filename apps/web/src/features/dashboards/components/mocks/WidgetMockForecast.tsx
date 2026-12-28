import { useFormatter, useTranslations } from 'next-intl';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import CycleStatRow from '@/components/common/cycle-report/CycleStatRow';
import { ChartContainer, type ChartConfig } from '@/components/ui/chart';
import { formatDate, formatShortDate } from '@/utils/dates';
import { mockDay } from '../../utils/widgetMocks';

// The chance the open issues are all done by the end of each of the next 14 weeks.
const CHANCES = [0, 0, 0, 0.02, 0.08, 0.21, 0.42, 0.63, 0.79, 0.89, 0.95, 0.98, 0.99, 1];
// The weeks the chance passes 50%, 85% and 95%.
const LIKELY = { p50: 7, p85: 9, p95: 10 } as const;

// The delivery forecast widget with a sample forecast.
export default function WidgetMockForecast() {
  const t = useTranslations('dashboards.mocks');
  const format = useFormatter();
  const config = { share: { color: 'var(--chart-1)' } } satisfies ChartConfig;
  const data = CHANCES.map((share, week) => ({ date: mockDay(week * 7), share }));
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {t('forecastSummary', { open: 34, pace: format.number(4.5), weeks: 12 })}
      </p>
      <CycleStatRow
        inset="px-3"
        small
        stats={(['p50', 'p85', 'p95'] as const).map((key) => ({
          key,
          label: t(`likely.${key}`),
          value: formatDate(mockDay(LIKELY[key] * 7)),
        }))}
      />
      <ChartContainer
        config={config}
        dir="ltr"
        data-fill
        className="aspect-auto min-h-0 w-full flex-1 [font-feature-settings:normal]"
      >
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={{ stroke: 'var(--border)' }}
            tickMargin={8}
            minTickGap={48}
            fontSize={12}
            tickFormatter={(date) => formatShortDate(String(date))}
          />
          <YAxis
            width={40}
            domain={[0, 1]}
            ticks={[0, 0.5, 0.85, 1]}
            tickLine={false}
            axisLine={false}
            fontSize={12}
            tickFormatter={(share) =>
              format.number(Number(share), { style: 'percent', maximumFractionDigits: 0 })
            }
          />
          <Area
            dataKey="share"
            type="stepAfter"
            stroke="var(--color-share)"
            fill="var(--color-share)"
            fillOpacity={0.2}
            strokeWidth={1.5}
            isAnimationActive={false}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}
