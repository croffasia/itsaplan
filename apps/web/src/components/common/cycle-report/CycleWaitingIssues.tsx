'use client';

import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import type { CycleReport } from '@/lib/api/endpoints/cycles';
import { formatWait } from '@/utils/cycleReport';

// The open issues of a running cycle or an initiative that have sat longest in their started
// column, in a box under the column times. CycleReportIssueRow draws a rule under each issue,
// which a box does not take, so the rows are drawn here.
export default function CycleWaitingIssues({ waiting }: { waiting: CycleReport['waiting'] }) {
  const t = useTranslations('cycles.report');
  const { onOpenIssue } = useShell();
  if (waiting.length === 0) return null;

  return (
    <div className="mt-5 rounded-lg bg-muted/40 px-3 py-2">
      <p className="pt-1 pb-2 text-xs text-muted-foreground">{t('waiting')}</p>
      {waiting.map((issue) => (
        <button
          key={issue.id}
          type="button"
          onClick={() => onOpenIssue(issue.id)}
          className="grid h-8 w-full grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3 text-start text-sm hover:bg-accent/40"
        >
          <span dir="ltr" className="truncate text-xs text-muted-foreground tabular-nums">
            {issue.projectKey}-{issue.sequenceNumber}
          </span>
          <span dir="auto" className="truncate">
            {issue.title}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t('waitingIn', { time: formatWait(issue.days), column: issue.columnName })}
          </span>
        </button>
      ))}
    </div>
  );
}
