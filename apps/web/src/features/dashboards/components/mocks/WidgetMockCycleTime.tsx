import { useFormatter, useTranslations } from 'next-intl';
import { CartesianGrid, Cell, ReferenceLine, Scatter, ScatterChart, XAxis, YAxis } from 'recharts';
import { ChartContainer } from '@/components/ui/chart';
import { formatDays } from '@/utils/cycleReport';
import { formatShortDate } from '@/utils/dates';
import { mockDay, mockNoise } from '../../utils/widgetMocks';

const DAYS = 84;
const SPREAD = { p50: 3, p85: 8 };
// The colors of three issue types.
const TYPES = ['#3b82f6', '#ef4444', '#a855f7'];

// Issues done over the last 12 weeks: most of them quick, a few slow.
const POINTS = Array.from({ length: 42 }, (_, i) => ({
  x: Math.round((i / 42) * DAYS + mockNoise(i + 100) * 2) - DAYS,
  y: Number((0.5 + mockNoise(i) ** 3 * 14).toFixed(1)),
  color: TYPES[Math.floor(mockNoise(i + 200) * TYPES.length)]!,
}));

const TICKS = [-84, -70, -56, -42, -28, -14, 0];

// The cycle time widget with sample issues.
export default function WidgetMockCycleTime() {
  const t = useTranslations('dashboards.mocks');
  const format = useFormatter();
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        {t('cycleTimeLine', {
          p50: formatDays(SPREAD.p50),
          p85: formatDays(SPREAD.p85),
          done: format.number(POINTS.length),
        })}
      </p>
      <ChartContainer
        dir="ltr"
        config={{}}
        data-fill
        className="aspect-auto min-h-0 w-full flex-1 [font-feature-settings:normal]"
      >
        <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            type="number"
            dataKey="x"
            domain={[-DAYS, 0]}
            ticks={TICKS}
            tickFormatter={(value) => formatShortDate(mockDay(Number(value)))}
            tickLine={false}
            axisLine={{ stroke: 'var(--border)' }}
            tickMargin={8}
            fontSize={12}
          />
          <YAxis
            type="number"
            dataKey="y"
            width={40}
            tickLine={false}
            axisLine={false}
            fontSize={12}
            tickFormatter={(value) => formatDays(Number(value))}
          />
          {(['p50', 'p85'] as const).map((key) => (
            <ReferenceLine
              key={key}
              y={SPREAD[key]}
              stroke="var(--muted-foreground)"
              strokeDasharray="4 4"
              label={{
                value: t(key, { days: formatDays(SPREAD[key]) }),
                position: key === 'p50' ? 'insideTopLeft' : 'insideTopRight',
                fontSize: 11,
                fill: 'var(--muted-foreground)',
                stroke: 'var(--background)',
                strokeWidth: 3,
                paintOrder: 'stroke',
              }}
            />
          ))}
          <Scatter data={POINTS} isAnimationActive={false}>
            {POINTS.map((point, i) => (
              <Cell key={i} fill={point.color} />
            ))}
          </Scatter>
        </ScatterChart>
      </ChartContainer>
    </div>
  );
}
