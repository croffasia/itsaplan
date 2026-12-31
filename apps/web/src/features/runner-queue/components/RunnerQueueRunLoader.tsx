import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import LoadFailed from '@/components/common/page/LoadFailed';
import { useRunnerQueueRunQuery } from '@/services/runnerQueue.service';

// The run of a queue, or why it is not there to show.
export default function RunnerQueueRunLoader({
  api,
  runId,
  children,
}: {
  api: string;
  runId: number;
  children: (run: RunnerQueueRun) => ReactNode;
}) {
  const t = useTranslations('issue.agentRuns');
  const query = useRunnerQueueRunQuery(api, runId);
  const { error } = query;
  const denied = error instanceof ApiError && (error.status === 403 || error.status === 404);
  // Only a refusal hides the run; another failure keeps what was read, or offers a retry.
  const run = denied ? null : query.data?.items[0];
  if (query.isLoading) return <p className="text-sm text-muted-foreground">{t('loading')}</p>;
  if (!run && error && !denied) return <LoadFailed onRetry={() => void query.refetch()} />;
  if (!run) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t('runNotFound')}
      </p>
    );
  }
  return children(run);
}
