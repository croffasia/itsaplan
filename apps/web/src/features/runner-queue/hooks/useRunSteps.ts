import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import { useRunTraceQuery } from '@/services/runnerQueue.service';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { traceParts } from '@/components/common/agent-runs/traceParts';

// The steps of the run's latest attempt, read through the same queries as its Steps tab,
// so the tab can say how many there are and whether one failed before it is opened.
export function useRunSteps(run: RunnerQueueRun) {
  const trace = useRunTraceQuery(run.id, undefined, run.canReadSteps);
  useLiveRefresh({ scope: revScope.runnerQueue, targets: [qk.runTrace(run.id)] });
  const detail = trace.isError ? null : trace.data;
  return detail ? traceParts(detail.spans) : undefined;
}
