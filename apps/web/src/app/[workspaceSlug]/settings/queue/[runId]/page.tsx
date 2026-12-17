'use client';

import { useParams } from 'next/navigation';
import RunnerQueueRunPage from '@/features/runner-queue/RunnerQueueRunPage';
import { workspaceQueueScope } from '@/features/runner-queue/utils/queueScopes';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';

// A run id that is not a number reads as a run the queue does not hold.
export default function Page() {
  const { runId } = useParams<{ runId: string }>();
  const workspace = useCurrentWorkspace();
  return (
    workspace && <RunnerQueueRunPage scope={workspaceQueueScope(workspace)} runId={Number(runId)} />
  );
}
