'use client';

import { useTranslations } from 'next-intl';
import { formatDateTime } from '@/utils/dates';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import WorkflowStepStatus from './WorkflowStepStatus';
import type { WorkflowRun } from './useWorkflows';

export default function WorkflowRunList({
  runs,
  hasMore,
  loadingMore,
  onMore,
  openId,
  onOpen,
}: {
  runs: WorkflowRun[];
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  openId: number | null;
  onOpen: (id: number) => void;
}) {
  const t = useTranslations('zuna.workflows');
  const tCommon = useTranslations('common');
  if (runs.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">{t('noRuns')}</p>;
  }
  return (
    <ul className="flex flex-col gap-0.5 overflow-y-auto bg-muted/30 p-2">
      {runs.map((run) => (
        <li key={run.id}>
          <button
            type="button"
            onClick={() => onOpen(run.id)}
            className={cn(
              'flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-muted',
              openId === run.id && 'bg-muted',
            )}
          >
            <WorkflowStepStatus status={run.status} />
            <span className="min-w-0 flex-1 truncate">
              #{run.id} · {t(`triggerType.${run.triggerType}`)}
              {run.issueIdentifier && ` · ${run.issueIdentifier}`}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatDateTime(run.createdAt)}
            </span>
          </button>
        </li>
      ))}
      {hasMore && (
        <li>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full"
            disabled={loadingMore}
            onClick={onMore}
          >
            {tCommon('showMore')}
          </Button>
        </li>
      )}
    </ul>
  );
}
