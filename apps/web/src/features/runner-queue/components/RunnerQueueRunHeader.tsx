import { useContext } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Ban, Check, ChevronLeft, Clock, LoaderCircle, Send, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import { cn } from '@/lib/utils';
import { ClosedWorkItemsCtx } from '@/context/closedWorkItems';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { issuePath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { outcomeDetail } from '../utils/outcomeDetail';
import { runIssueKey } from '../utils/runIssueKey';
import { runPath } from '../utils/runPath';
import { waitsForRunner } from '../utils/waitsForRunner';
import RunnerQueueCopyLink from './RunnerQueueCopyLink';
import RunnerQueueRunStopButton from './RunnerQueueRunStopButton';

const OUTCOME = {
  success: [Check, 'bg-green-500/15 text-green-500'],
  failed: [X, 'bg-destructive/15 text-destructive-text'],
  running: [LoaderCircle, 'bg-muted [&>svg]:animate-spin motion-reduce:[&>svg]:animate-none'],
  queued: [Clock, 'bg-warning/15 text-warning'],
  canceled: [Ban, 'bg-muted text-muted-foreground'],
} as const;

// How the run went and what it ran on, with its links. On the page of `listPath` it also has
// the link to the run and, on a phone, which hides the list while a run is open, the way
// back to it; in the side panel both are in the bar over it.
export default function RunnerQueueRunHeader({
  run,
  listPath,
}: {
  run: RunnerQueueRun;
  listPath?: string;
}) {
  const t = useTranslations('issue.agentRuns');
  const relativeTime = useRelativeTime();
  const ws = useWorkspaceSlug();
  const [StateIcon, tone] = OUTCOME[run.executionState];
  const Icon = run.executionState === 'queued' && run.runnerState === 'push' ? Send : StateIcon;
  const detail = outcomeDetail(run, t, relativeTime);
  const issueKey = runIssueKey(run);
  const isClosed = useContext(ClosedWorkItemsCtx).includes(run.projectRef);
  const href =
    run.sequenceNumber == null || isClosed
      ? null
      : issuePath(ws, run.projectRef, run.sequenceNumber);
  const subject = issueKey ? (
    <>
      <span className="me-1.5 text-muted-foreground tabular-nums">{issueKey}</span>
      <span className="group-hover:underline">{run.issueTitle}</span>
    </>
  ) : (
    run.scheduleName && (
      <span className="text-muted-foreground">{t('scheduleRun', { name: run.scheduleName })}</span>
    )
  );

  return (
    <header className="space-y-4">
      {listPath && (
        <Link
          href={listPath}
          className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground md:hidden"
        >
          <ChevronLeft aria-hidden className="size-3.5 rtl:rotate-180" />
          {t('queueTitle')}
        </Link>
      )}
      <div
        className={cn('flex flex-wrap gap-x-3.5 gap-y-3', subject ? 'items-start' : 'items-center')}
      >
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tone)}>
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1 basis-60 space-y-0.5">
          <h2 className="text-xl font-semibold">
            {waitsForRunner(run) ? t('waitingForRunner') : t(run.executionState)}
            {detail && <span className="font-normal text-muted-foreground"> · {detail}</span>}
          </h2>
          {subject && (
            <p className="line-clamp-2 text-sm">
              {href ? (
                <Link
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group"
                  dir="auto"
                >
                  {subject}
                </Link>
              ) : (
                <span dir="auto">{subject}</span>
              )}
            </p>
          )}
        </div>
        <span className="flex items-center gap-1.5">
          {listPath && <RunnerQueueCopyLink path={runPath(ws, run, listPath)} />}
          <RunnerQueueRunStopButton run={run} />
          {href && (
            <Button asChild variant="secondary" size="sm">
              <Link href={href} target="_blank" rel="noopener noreferrer">
                {t('openWorkItem')}
                <ArrowUpRight />
              </Link>
            </Button>
          )}
        </span>
      </div>
    </header>
  );
}
