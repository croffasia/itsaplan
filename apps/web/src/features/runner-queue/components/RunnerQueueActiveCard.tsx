import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import { cn } from '@/lib/utils';
import { formatTime } from '@/utils/dates';
import RelativeTime from '@/components/common/RelativeTime';
import AgentRunStateIcon from '@/components/common/agent-runs/AgentRunStateIcon';
import { runPlace } from '../utils/runIssueKey';
import { runTitle } from '../utils/runTitle';
import { waitsForRunner } from '../utils/waitsForRunner';
import RunnerQueueLink from './RunnerQueueLink';

type Translate = ReturnType<typeof useTranslations<'issue.agentRuns'>>;

// What the run waits on, and when that changes. A push agent's presence is unknown, so
// only the endpoint's last refusal is shown for it.
function runStatus(run: RunnerQueueRun, t: Translate): { label: string; aside: ReactNode } {
  if (run.executionState === 'running') {
    return {
      label: t('running'),
      aside: <RelativeTime value={run.startedAt ?? run.createdAt} />,
    };
  }
  const due = new Date(run.nextAttemptAt) > new Date();
  const time = formatTime(run.nextAttemptAt);
  if (run.lastError) return { label: run.lastError, aside: due ? t('retryAt', { time }) : null };
  const queuedAt = <RelativeTime value={run.createdAt} />;
  if (waitsForRunner(run)) return { label: t('waitingForRunner'), aside: queuedAt };
  return { label: t('queued'), aside: due ? t('startsAt', { time }) : queuedAt };
}

export default function RunnerQueueActiveCard({
  run,
  href,
  selected,
  acrossProjects,
}: {
  run: RunnerQueueRun;
  href: string;
  selected: boolean;
  acrossProjects: boolean;
}) {
  const t = useTranslations('issue.agentRuns');
  const { label, aside } = runStatus(run, t);
  const meta = [
    `@${run.username}`,
    runPlace(run, acrossProjects),
    t(`triggers.${run.trigger}`),
    run.initiator?.name,
    run.attempts > 1 ? t('attemptsCount', { count: run.attempts }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <RunnerQueueLink
      runId={run.id}
      href={href}
      aria-current={selected || undefined}
      className={cn(
        'flex w-full flex-col gap-1 rounded-lg bg-card px-3 py-2.5 text-start ring-1 ring-border hover:bg-accent/50',
        selected && 'ring-[1.5px] ring-foreground',
      )}
    >
      <span
        className={cn(
          'flex w-full items-center gap-1.5 text-xs font-medium',
          run.executionState === 'queued' && 'text-warning',
        )}
      >
        <AgentRunStateIcon run={run} className="size-3.5" />
        <span className="truncate">{label}</span>
        {aside && (
          <span className="ms-auto shrink-0 font-normal text-muted-foreground">{aside}</span>
        )}
      </span>
      <span className="line-clamp-2 text-sm font-medium" dir="auto">
        {runTitle(run)}
      </span>
      <span className="truncate text-xs text-muted-foreground">{meta}</span>
    </RunnerQueueLink>
  );
}
