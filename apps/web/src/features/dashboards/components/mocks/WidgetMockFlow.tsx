import { useTranslations } from 'next-intl';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, type ChartConfig } from '@/components/ui/chart';
import { formatShortDate } from '@/utils/dates';
import { mockDay, mockNoise } from '../../utils/widgetMocks';

// The columns from the first in the stack to the last, with their colors.
const COLUMNS = [
  { key: 'done', color: '#22c55e' },
  { key: 'review', color: '#f59e0b' },
  { key: 'inProgress', color: '#3b82f6' },
  { key: 'todo', color: '#a1a1aa' },
] as const;

const DAYS = 30;

// How many issues each column holds on each of the last 30 days.
const DATA = Array.from({ length: DAYS }, (_, i) => ({
  date: i - DAYS + 1,
  done: Math.round(6 + i * 1.3),
  review: Math.round(3 + mockNoise(i) * 3),
  inProgress: Math.round(7 + mockNoise(i + 40) * 4),
  todo: Math.round(24 - i * 0.35 + mockNoise(i + 80) * 3),
}));

// The cumulative flow widget with sample columns.
export default function WidgetMockFlow() {
  const t = useTranslations('dashboards.mocks.columns');
  const config: ChartConfig = Object.fromEntries(
    COLUMNS.map((column) => [column.key, { label: t(column.key), color: column.color }]),
  );
  const data = DATA.map((day) => ({ ...day, date: mockDay(day.date) }));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap gap-1">
        {[...COLUMNS].reverse().map((column) => (
          <span key={column.key} className="flex h-7 items-center gap-1.5 px-2 text-xs">
            <span
              className="size-2.5 shrink-0 rounded-[2px]"
              style={{ backgroundColor: column.color }}
            />
            {t(column.key)}
          </span>
        ))}
      </div>
      <ChartContainer
        dir="ltr"
        config={config}
        data-fill
        className="mt-3 aspect-auto min-h-0 w-full flex-1 [font-feature-settings:normal]"
      >
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={{ stroke: 'var(--border)' }}
            tickMargin={8}
            minTickGap={40}
            fontSize={12}
            tickFormatter={(date) => formatShortDate(String(date))}
          />
          <YAxis width={36} tickLine={false} axisLine={false} fontSize={12} />
          {COLUMNS.map((column) => (
            <Area
              key={column.key}
              dataKey={column.key}
              stackId="flow"
              type="linear"
              stroke={`var(--color-${column.key})`}
              fill={`var(--color-${column.key})`}
              fillOpacity={0.3}
              strokeWidth={1.5}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ChartContainer>
    </div>
  );
}
