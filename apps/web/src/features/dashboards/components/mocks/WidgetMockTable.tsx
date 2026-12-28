import { useFormatter, useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const CELL = 'flex h-9 w-full items-center justify-center rounded-md tabular-nums';
const COLUMNS = ['todo', 'inProgress', 'review', 'done'] as const;

// Each issue type: its color, the width of its name and its counts by column.
const ROWS = [
  { color: '#3b82f6', name: '60%', counts: [12, 5, 2, 31] },
  { color: '#ef4444', name: '45%', counts: [7, 3, 1, 18] },
  { color: '#a855f7', name: '70%', counts: [9, 4, 3, 12] },
  { color: '#22c55e', name: '50%', counts: [4, 0, 1, 9] },
];

const MOST = Math.max(...ROWS.flatMap((row) => row.counts));

// The table widget with sample issue types by column.
export default function WidgetMockTable() {
  const t = useTranslations('dashboards.mocks');
  const format = useFormatter();
  return (
    <table className="w-full min-w-[480px] table-fixed border-separate border-spacing-0 text-sm">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="w-36" />
          {COLUMNS.map((column) => (
            <th key={column} className="truncate px-1 pb-2 font-normal">
              {t(`columns.${column}`)}
            </th>
          ))}
          <th className="w-20 px-1 pb-2 font-normal">{t('total')}</th>
        </tr>
      </thead>
      <tbody>
        {ROWS.map((row) => (
          <tr key={row.color}>
            <th className="py-0.5 pe-4 font-normal">
              <span className="flex items-center">
                <span
                  className="me-1.5 size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: row.color }}
                />
                <Skeleton className="h-3" style={{ width: row.name }} />
              </span>
            </th>
            {row.counts.map((count, c) => (
              <td key={COLUMNS[c]} className="p-0.5">
                <span
                  className={cn(CELL, count === 0 && 'text-muted-foreground')}
                  style={
                    count > 0
                      ? {
                          backgroundColor: `color-mix(in oklab, var(--foreground) ${
                            4 + Math.round((count / MOST) * 20)
                          }%, transparent)`,
                        }
                      : undefined
                  }
                >
                  {format.number(count)}
                </span>
              </td>
            ))}
            <td className="p-0.5">
              <span className={cn(CELL, 'font-medium')}>
                {format.number(row.counts.reduce((sum, count) => sum + count, 0))}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
