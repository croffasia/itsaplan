import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import type { AgentRunStatus } from '@/lib/api/endpoints/agents';
import { useRunTraceQuery } from '@/services/runnerQueue.service';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { traceParts } from './traceParts';
import AgentRunAttempts from './AgentRunAttempts';
import AgentRunSteps from './AgentRunSteps';

interface Run {
  id: number;
  kind: string;
  status: AgentRunStatus;
  receivedAt: string | null;
}

// Why the run shows no steps: it still waits or works, an external agent never received it,
// or it ended with none kept, as the trace retention deletes old ones and an endpoint or an
// older runner may send none.
function noStepsKey(run: Run) {
  if (run.status === 'pending') return 'noTrace';
  if (run.kind === 'internal') return 'noSteps';
  if (run.receivedAt == null) return 'notReceived';
  return 'externalHint';
}

export default function AgentRunTraceSteps({ run }: { run: Run }) {
  const t = useTranslations('issue.agentRuns');
  const [attempt, setAttempt] = useState<number>();
  const latest = useRunTraceQuery(run.id);
  const query = useRunTraceQuery(run.id, attempt);
  useLiveRefresh({ scope: revScope.runnerQueue, targets: [qk.runTrace(run.id)] });
  const detail = query.isError ? null : query.data;
  const count = (latest.isError ? null : latest.data?.attempts) ?? 1;
  // The steps are for whoever may change the project's agents and for the run's initiator.
  if (latest.error instanceof ApiError && latest.error.status === 403) return null;
  const attempts = (
    <AgentRunAttempts
      count={count}
      current={attempt ?? count}
      onSelect={(picked) => setAttempt(picked === count ? undefined : picked)}
    />
  );
  const sessionUrl = detail?.trace.sessionUrl;
  return (
    <div className="space-y-2">
      {query.isLoading && <p className="text-xs text-muted-foreground">{t('loadingSteps')}</p>}
      {query.isError &&
        (attempt == null ? (
          <p role="alert" className="text-xs text-destructive">
            {t('stepsLoadError')}
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{t('attemptNotRecorded')}</p>
            {attempts}
          </div>
        ))}
      {query.isSuccess && !detail && (
        <p className="text-sm text-muted-foreground">{t(noStepsKey(run))}</p>
      )}
      {detail?.trace.truncated && (
        <p role="status" className="text-xs text-muted-foreground">
          {t('traceTruncated')}
        </p>
      )}
      {detail && (
        <AgentRunSteps
          parts={traceParts(detail.spans)}
          controls={
            <>
              {attempts}
              {sessionUrl && (
                <a
                  className="text-xs text-primary underline"
                  href={sessionUrl}
                  title={t('sessionHint')}
                >
                  {t('openCodex')}
                </a>
              )}
            </>
          }
        />
      )}
    </div>
  );
}
