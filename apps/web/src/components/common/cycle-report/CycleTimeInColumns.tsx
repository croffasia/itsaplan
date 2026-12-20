'use client';

import { useTranslations } from 'next-intl';
import type { ScopeReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { DEFAULT_COLOR } from '@/utils/project';
import { formatDays, noCycleTimeReason } from '@/utils/cycleReport';
import CycleWaitingIssues from './CycleWaitingIssues';
import CycleReportHeading from './CycleReportHeading';

// How long the report's done issues spent in each started column, drawn as the issue Stats
// bar draws an issue's: a share per column in its color, then the legend and the cycle
// time. Below it, the issues waiting longest. It shows whatever the project's issue Stats
// setting is. `hideHeading` leaves out the section heading for a frame that has its own
// title.
export default function CycleTimeInColumns({
  project,
  report,
  hideHeading,
}: {
  project: ProjectDetail;
  report: ScopeReport;
  hideHeading?: boolean;
}) {
  const t = useTranslations('cycles.report');
  const times = report.timeInColumns;
  const colors = new Map(project.columns.map((column) => [column.id, column.color]));
  const total = times.columns.reduce((sum, column) => sum + column.days, 0);
  // A share in percent: flex-grow values summing under 1 leave the rest of the bar empty.
  const rows = times.columns.map((column) => ({
    ...column,
    color: colors.get(column.columnId) || DEFAULT_COLOR,
    duration: formatDays(column.days),
    share: total > 0 ? (column.days / total) * 100 : 0,
  }));

  return (
    <section>
      {!hideHeading && <CycleReportHeading>{t('timeInColumns')}</CycleReportHeading>}
      {times.cycleTimeDays == null ? (
        <p className="text-sm text-muted-foreground">{t(noCycleTimeReason(report))}</p>
      ) : (
        // Time runs left to right in every language, as on the issue Stats bar.
        <div dir="ltr">
          <div className="flex h-2 gap-0.5 overflow-hidden rounded-sm">
            {rows.map((column) => (
              <span
                key={column.columnId}
                title={`${column.name} · ${column.duration}`}
                className="min-w-1 opacity-90"
                style={{ backgroundColor: column.color, flexGrow: column.share, flexBasis: 0 }}
              />
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
            {rows.map((column) => (
              <div key={column.columnId} className="flex items-center gap-1.5">
                <span
                  className="size-2 shrink-0 rounded-xs"
                  style={{ backgroundColor: column.color }}
                />
                <span dir="auto">{column.name}</span>
                <span className="font-medium text-foreground tabular-nums">{column.duration}</span>
              </div>
            ))}
            <span
              title={t('cycleTimeHint')}
              className="ms-auto flex cursor-default items-center gap-1.5 underline decoration-dotted underline-offset-4"
            >
              {t('cycleTime')}
              <span className="font-medium text-foreground tabular-nums">
                {formatDays(times.cycleTimeDays)}
              </span>
            </span>
          </div>
        </div>
      )}
      <CycleWaitingIssues waiting={report.waiting} />
    </section>
  );
}
