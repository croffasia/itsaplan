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
  const missing = error instanceof ApiError && [400, 403, 404].includes(error.status);
  const run = query.isError ? null : query.data?.items[0];
  if (query.isLoading) return <p className="text-sm text-muted-foreground">{t('loading')}</p>;
  // A refusal, or a run id the queue rejects, reads as missing; other failures may pass on a retry.
  if (error && !missing) return <LoadFailed onRetry={() => void query.refetch()} />;
  if (!run) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t('runNotFound')}
      </p>
    );
  }
  return children(run);
}
