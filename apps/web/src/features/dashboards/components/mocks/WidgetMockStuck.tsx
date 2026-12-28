import { useFormatter, useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDays } from '@/utils/cycleReport';

// Each issue: its number, the width of its title, its column, the days it has been there
// and the days 85% of issues leave that column within.
const ISSUES = [
  { number: 142, title: '80%', column: 'review', days: 11, usual: 4 },
  { number: 128, title: '65%', column: 'inProgress', days: 16, usual: 7 },
  { number: 151, title: '90%', column: 'review', days: 8, usual: 4 },
  { number: 117, title: '55%', column: 'inProgress', days: 12, usual: 7 },
  { number: 160, title: '70%', column: 'inProgress', days: 9, usual: 7 },
] as const;

// The stuck issues widget with sample issues.
export default function WidgetMockStuck() {
  const t = useTranslations('dashboards.mocks');
  const format = useFormatter();
  return (
    <div className="flex min-h-0 flex-col rounded-lg bg-muted/40 px-3 py-2">
      <p className="pt-1 pb-2 text-xs text-muted-foreground">
        {t('stuckHeading', {
          count: format.number(ISSUES.length),
          started: format.number(14),
        })}
      </p>
      {ISSUES.map((issue) => (
        <div
          key={issue.number}
          className="grid min-h-8 grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 py-1 text-sm"
        >
          <span dir="ltr" className="text-xs text-muted-foreground tabular-nums">
            WEB-{issue.number}
          </span>
          <span className="min-w-0">
            <Skeleton className="my-1 h-3" style={{ width: issue.title }} />
            <span className="block text-xs text-muted-foreground">
              {t('usuallyLeaves', {
                column: t(`columns.${issue.column}`),
                days: formatDays(issue.usual),
              })}
            </span>
          </span>
          <span className="text-xs font-medium text-warning tabular-nums">
            {formatDays(issue.days)}
          </span>
        </div>
      ))}
    </div>
  );
}
