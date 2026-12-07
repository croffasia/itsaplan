import { useRef } from 'react';
import { Bar, ComposedChart, ReferenceLine, XAxis, YAxis } from 'recharts';
import { useFormatter, useTranslations } from 'next-intl';
import { averageDigits, type VelocityCycle } from '@/utils/cycleVelocity';
import { useElementWidth } from '@/hooks/useElementWidth';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import CycleReportHeading from './CycleReportHeading';
import CycleChartLegend from './CycleChartLegend';

// The burnup's colors: planned as its scope, faded, and done as its done.
const PLANNED_COLOR = 'color-mix(in oklab, var(--chart-1) 35%, transparent)';
const DONE_COLOR = 'var(--chart-2)';

// The room a cycle's pair of bars takes on the chart.
const SLOT_WIDTH = 88;

// How many issues each of the last finished cycles planned and got done, oldest first,
// against the average done. Each cycle takes a slot of the same width from the start of
// the chart; the slots past the last cycle stay empty, so the bars do not spread over
// the width. `hideHeading` leaves out the section heading for a frame that has its own
// title; the legend stays.
export default function CycleVelocityChart({
  cycles,
  averageDone,
  hideHeading,
}: {
  cycles: VelocityCycle[];
  averageDone: number;
  hideHeading?: boolean;
}) {
  const t = useTranslations('cycles.velocity');
  const format = useFormatter();
  const ref = useRef<HTMLElement>(null);
  const slots = Math.max(cycles.length, Math.floor(useElementWidth(ref) / SLOT_WIDTH));
  const config: ChartConfig = {
    planned: { label: t('planned'), color: PLANNED_COLOR },
    done: { label: t('done'), color: DONE_COLOR },
  };
  const data = [
    ...cycles.map((cycle) => ({
      name: cycle.name,
      planned: cycle.planned.issues,
      done: cycle.completed.issues,
    })),
    ...Array.from({ length: slots - cycles.length }, () => ({ name: '' })),
  ];
  const label = t('chartLabel', {
    count: cycles.length,
    first: cycles[0].name,
    last: cycles.at(-1)!.name,
  });

  // Recharts draws to absolute SVG coordinates and does not read the document
  // direction, so the chart stays left to right.
  return (
    <section ref={ref}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        {!hideHeading && (
          <CycleReportHeading>{t('lastCycles', { count: cycles.length })}</CycleReportHeading>
        )}
        <CycleChartLegend
          items={[
            { key: 'planned', label: t('planned'), color: PLANNED_COLOR, swatch: 'square' },
            { key: 'done', label: t('done'), color: DONE_COLOR, swatch: 'square' },
            {
              key: 'average',
              label: t('averageDone'),
              color: 'var(--muted-foreground)',
              swatch: 'dashed',
            },
          ]}
        />
      </div>
      <ChartContainer
        dir="ltr"
        role="img"
        aria-label={label}
        config={config}
        className="mt-1 aspect-auto h-56 w-full [font-feature-settings:normal]"
      >
        <ComposedChart data={data} margin={{ top: 16, right: 0, bottom: 0, left: 0 }}>
          <XAxis
            dataKey="name"
            tickLine={false}
            axisLine={{ stroke: 'var(--border)' }}
            tickMargin={8}
            fontSize={12}
          />
          <YAxis hide />
          {/* No cursor: it would also mark the empty places past the last cycle. */}
          <ChartTooltip
            isAnimationActive={false}
            cursor={false}
            content={<ChartTooltipContent />}
          />
          <Bar
            dataKey="planned"
            fill="var(--color-planned)"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            isAnimationActive={false}
          />
          <Bar
            dataKey="done"
            fill="var(--color-done)"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            isAnimationActive={false}
          />
          <ReferenceLine
            y={averageDone}
            stroke="var(--muted-foreground)"
            strokeDasharray="4 4"
            label={{
              value: format.number(averageDone, averageDigits(averageDone)),
              position: 'insideBottomRight',
              fontSize: 11,
              fill: 'var(--muted-foreground)',
            }}
          />
        </ComposedChart>
      </ChartContainer>
    </section>
  );
}
