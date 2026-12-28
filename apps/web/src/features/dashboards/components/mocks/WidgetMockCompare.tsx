import { Fragment } from 'react';
import { ChevronRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDays } from '@/utils/cycleReport';
import { formatMinutes } from '@/utils/estimate';
import { mockWeeks } from '../../utils/widgetMocks';
import WidgetMockSparkline from './WidgetMockSparkline';

const NUMBER = 'py-1.5 ps-4 text-end tabular-nums whitespace-nowrap';
const COLUMNS = ['inProgress', 'done', 'cycleTime', 'stuck', 'overdue'] as const;

interface Row {
  name: string;
  inProgress: number;
  done: number;
  cycleTime: number;
  stuck: number;
  overdue: number;
  logged: number;
}

// Each team with its projects, the width of each name as a share of its cell.
const TEAMS: (Row & { projects: Row[] })[] = [
  {
    name: '45%',
    inProgress: 14,
    done: 38,
    cycleTime: 3.2,
    stuck: 2,
    overdue: 1,
    logged: 5160,
    projects: [
      { name: '60%', inProgress: 9, done: 24, cycleTime: 2.8, stuck: 1, overdue: 1, logged: 3240 },
      { name: '50%', inProgress: 5, done: 14, cycleTime: 4.1, stuck: 1, overdue: 0, logged: 1920 },
    ],
  },
  {
    name: '35%',
    inProgress: 8,
    done: 21,
    cycleTime: 5.4,
    stuck: 3,
    overdue: 2,
    logged: 2880,
    projects: [
      { name: '55%', inProgress: 6, done: 15, cycleTime: 5.0, stuck: 2, overdue: 2, logged: 2100 },
      { name: '40%', inProgress: 2, done: 6, cycleTime: 6.3, stuck: 1, overdue: 0, logged: 780 },
    ],
  },
];

// The projects compared widget with sample teams and projects.
export default function WidgetMockCompare() {
  const t = useTranslations('dashboards.mocks');
  const format = useFormatter();
  const row = (one: Row, nested: boolean, seed: number) => (
    <tr className={cn('border-b', nested && 'text-muted-foreground')}>
      <td className="py-1 pe-3">
        <span className={cn('flex min-h-8 items-center gap-2', nested && 'ps-5.5')}>
          {!nested && (
            <ChevronRight className="size-3.5 shrink-0 rotate-90 text-muted-foreground" />
          )}
          <Skeleton className="h-3 max-w-40" style={{ width: one.name }} />
        </span>
      </td>
      <td className={NUMBER}>{format.number(one.inProgress)}</td>
      <td className={NUMBER}>
        <span className="inline-flex items-center gap-2.5">
          <WidgetMockSparkline counts={mockWeeks(one.done / 12, seed)} />
          <span className="min-w-6">{format.number(one.done)}</span>
        </span>
      </td>
      <td className={NUMBER}>{formatDays(one.cycleTime)}</td>
      <td className={cn(NUMBER, one.stuck > 0 && !nested && 'text-warning')}>
        {format.number(one.stuck)}
      </td>
      <td className={cn(NUMBER, one.overdue === 0 && 'text-muted-foreground')}>
        {format.number(one.overdue)}
      </td>
      <td className={NUMBER}>{formatMinutes(one.logged)}</td>
    </tr>
  );

  return (
    <table className="w-full min-w-[640px] text-sm">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="h-9 pb-2 text-start font-normal">{t('teamAndProject')}</th>
          {COLUMNS.map((column) => (
            <th key={column} className="ps-4 pb-2 text-end font-normal">
              {t(`figures.${column}`)}
            </th>
          ))}
          <th className="ps-4 pb-2 text-end font-normal">{t('logged')}</th>
        </tr>
      </thead>
      <tbody>
        {TEAMS.map((team, i) => (
          <Fragment key={team.name}>
            {row(team, false, i)}
            {team.projects.map((project, k) => (
              <Fragment key={project.name}>{row(project, true, i * 10 + k + 1)}</Fragment>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
