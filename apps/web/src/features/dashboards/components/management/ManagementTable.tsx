import { useFormatter, useTranslations } from 'next-intl';
import type { ManagementPerson } from '@/lib/api/endpoints/analytics';
import type { Project } from '@/lib/api/endpoints/projects';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { hours, percent, type ManagementTotals } from '../../utils/management';

export default function ManagementTable({
  project,
  rows,
  totals,
}: {
  project: Project;
  rows: ManagementPerson[];
  totals: ManagementTotals;
}) {
  const t = useTranslations('dashboards');
  const format = useFormatter();
  const ratio = (part: number, total: number) => {
    const value = percent(part, total);
    return value == null
      ? '—'
      : format.number(value / 100, { style: 'percent', maximumFractionDigits: 2 });
  };
  const share = (part: number, total: number, color: string) => (
    <div className="grid min-w-20 gap-1">
      {ratio(part, total)}
      <div className="h-1 rounded-full bg-muted" aria-hidden>
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: (percent(part, total) ?? 0) + '%' }}
        />
      </div>
    </div>
  );
  const headings = [
    'assigned',
    'completed',
    'overdue',
    'blocked',
    'progress',
    'onTime',
    'workShare',
    ...(project.timeEstimateEnabled ? ['estimated' as const] : []),
    ...(project.timeLoggingEnabled ? ['logged' as const, 'timeShare' as const] : []),
  ] as const;
  return (
    <Table className="text-end text-xs tabular-nums">
      <TableHeader>
        <TableRow>
          <TableHead className="sticky start-0 bg-card text-start">
            {t('management.member')}
          </TableHead>
          {headings.map((key) => (
            <TableHead key={key} className="text-end whitespace-normal">
              {t(`management.${key}`)}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((p) => (
          <TableRow key={p.userId ?? '-'}>
            <th
              scope="row"
              className="sticky start-0 max-w-40 min-w-24 bg-card p-2 text-start font-medium wrap-anywhere"
            >
              <bdi>{p.name ?? t('defaultWidgets.unassigned')}</bdi>
            </th>
            <TableCell>{p.assigned}</TableCell>
            <TableCell>{p.completed}</TableCell>
            <TableCell>{p.overdue}</TableCell>
            <TableCell>{p.blocked}</TableCell>
            <TableCell>{ratio(p.completed, p.assigned)}</TableCell>
            <TableCell>{ratio(p.onTime, p.withDueDate)}</TableCell>
            <TableCell>{share(p.completed, totals.completed, 'bg-chart-2')}</TableCell>
            {project.timeEstimateEnabled && (
              <TableCell>{format.number(hours(p.estimateMinutes))}</TableCell>
            )}
            {project.timeLoggingEnabled && (
              <>
                <TableCell>{format.number(hours(p.loggedMinutes))}</TableCell>
                <TableCell>{share(p.loggedMinutes, totals.loggedMinutes, 'bg-chart-1')}</TableCell>
              </>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
