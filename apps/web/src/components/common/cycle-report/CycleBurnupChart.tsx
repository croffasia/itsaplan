import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
  type XAxisTickContentProps,
} from 'recharts';
import { useRef } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { formatDate, formatShortDate } from '@/utils/dates';
import { burnupScale, burnupTicks, type CycleBurnupPoint } from '@/utils/cyclePace';
import { useElementWidth } from '@/hooks/useElementWidth';
import { cn } from '@/lib/utils';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

// The room a day's name on the x axis takes, and the chart's side margins.
const TICK_WIDTH = 48;
const MARGIN = 20;

// The series whose tooltip value carries its story points too.
const POINTS_OF: Record<string, keyof CycleBurnupPoint> = {
  scope: 'scopePoints',
  completed: 'completedPoints',
};

// The burnup's chart, each series in its `config` color. `today` is the day a running
// cycle is on, null for a finished one; `label` is what a screen reader reads for it.
// `withPoints` adds the story points of the scope and done to the tooltip. `fill` takes
// the height the parent leaves instead of a fixed one.
export default function CycleBurnupChart({
  points,
  config,
  today,
  label,
  withPoints,
  fill,
}: {
  points: CycleBurnupPoint[];
  config: ChartConfig;
  today: string | null;
  label: string;
  withPoints: boolean;
  fill?: boolean;
}) {
  const t = useTranslations('cycles.report');
  const format = useFormatter();
  const scale = burnupScale(Math.max(...points.map((p) => p.scope ?? p.scopeAhead ?? p.pace)));
  const ref = useRef<HTMLDivElement>(null);
  const dayWidth = (useElementWidth(ref) - MARGIN * 2) / Math.max(1, points.length - 1);
  const ticks = burnupTicks(
    points.map((p) => p.date),
    today,
    Math.ceil(TICK_WIDTH / Math.max(1, dayWidth)),
  );

  // Recharts draws to absolute SVG coordinates and does not read the document
  // direction, so the chart stays left to right.
  return (
    <div ref={ref} className={cn(fill && 'min-h-0 flex-1')}>
      <ChartContainer
        dir="ltr"
        role="img"
        aria-label={label}
        config={config}
        className={cn(
          'aspect-auto w-full [font-feature-settings:normal]',
          fill ? 'h-full' : 'h-56',
        )}
      >
        <ComposedChart data={points} margin={{ top: 4, right: MARGIN, bottom: 0, left: MARGIN }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            ticks={ticks}
            interval={0}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tick={({ x, y, payload }: XAxisTickContentProps) => (
              <text
                x={x}
                y={y}
                dy={12}
                textAnchor="middle"
                fontSize={11}
                className={payload.value === today ? 'fill-foreground' : 'fill-muted-foreground'}
              >
                {payload.value === today ? t('today') : formatShortDate(String(payload.value))}
              </text>
            )}
          />
          <YAxis hide domain={[0, scale.at(-1)!]} ticks={scale} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(date) => formatDate(String(date))}
                formatter={(value, name, item) => {
                  const series = String(name);
                  const key = POINTS_OF[series];
                  const storyPoints = withPoints && key ? item.payload[key] : undefined;
                  return (
                    <>
                      <span
                        className="size-2.5 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="flex flex-1 items-center justify-between gap-4 leading-none">
                        <span className="text-muted-foreground">{config[series]?.label}</span>
                        <span className="font-mono font-medium text-foreground tabular-nums">
                          {format.number(Number(value))}
                          {storyPoints != null && (
                            <span className="font-sans font-normal text-muted-foreground">
                              {' · '}
                              {t('pointsValue', {
                                value: format.number(storyPoints, { maximumFractionDigits: 1 }),
                              })}
                            </span>
                          )}
                        </span>
                      </span>
                    </>
                  );
                }}
              />
            }
          />
          <Area
            dataKey="completed"
            stroke="var(--color-completed)"
            strokeWidth={2}
            fill="var(--color-completed)"
            fillOpacity={0.14}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="scope"
            stroke="var(--color-scope)"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="scopeAhead"
            stroke="var(--color-scopeAhead)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={false}
            tooltipType="none"
            isAnimationActive={false}
          />
          <Line
            dataKey="pace"
            stroke="var(--color-pace)"
            strokeWidth={1}
            strokeDasharray="2 4"
            dot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="grew"
            stroke="none"
            dot={{ r: 3, fill: 'var(--background)', stroke: 'var(--color-grew)', strokeWidth: 1.5 }}
            activeDot={false}
            tooltipType="none"
            isAnimationActive={false}
          />
          {today && <ReferenceLine x={today} stroke="var(--color-today)" />}
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}
