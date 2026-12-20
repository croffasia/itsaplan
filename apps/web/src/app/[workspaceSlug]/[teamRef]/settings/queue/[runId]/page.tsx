'use client';

import { useParams } from 'next/navigation';
import RunnerQueueRunPage from '@/features/runner-queue/RunnerQueueRunPage';
import { teamQueueScope } from '@/features/runner-queue/utils/queueScopes';
import { useRouteTeam } from '@/features/teams/hooks/useRouteTeam';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

// A run id that is not a number reads as a run the queue does not hold.
export default function Page() {
  const { runId } = useParams<{ runId: string }>();
  const ws = useWorkspaceSlug();
  const team = useRouteTeam();
  return team && <RunnerQueueRunPage scope={teamQueueScope(ws, team)} runId={Number(runId)} />;
}
