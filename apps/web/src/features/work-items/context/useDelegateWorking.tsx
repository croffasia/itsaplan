'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useWorkingRunsQuery } from '@/services/runnerQueue.service';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

const WorkingContext = createContext<ReadonlySet<string>>(new Set());

const keyOf = (issueId: number, agentUserId: string) => `${issueId}:${agentUserId}`;

// Which issues an agent works on now, read once for every card and row below. A run that
// loses its lease stops working without a write, which only the queue's marker shows.
export function DelegateWorkingProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const { data } = useWorkingRunsQuery(enabled);
  useLiveRefresh({ scope: revScope.runnerQueue, targets: [qk.workingRuns], enabled });
  const working = useMemo(
    () => new Set((data ?? []).map((run) => keyOf(run.issueId, run.agentUserId))),
    [data],
  );
  return <WorkingContext.Provider value={working}>{children}</WorkingContext.Provider>;
}

// Whether the issue's delegate works on it now. Another agent's run on the issue does not count.
export function useDelegateWorking(issue: { id: number; delegateUserId: string | null }) {
  const working = useContext(WorkingContext);
  return issue.delegateUserId != null && working.has(keyOf(issue.id, issue.delegateUserId));
}
