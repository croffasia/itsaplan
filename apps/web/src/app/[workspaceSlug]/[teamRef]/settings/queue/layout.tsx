'use client';

import type { ReactNode } from 'react';
import RunnerQueuePage from '@/features/runner-queue/RunnerQueuePage';
import { teamQueueScope } from '@/features/runner-queue/utils/queueScopes';
import TeamRunsFirstAgent from '@/features/teams/components/ai-agents/TeamRunsFirstAgent';
import { useRouteTeam } from '@/features/teams/hooks/useRouteTeam';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

// The runs of the team's projects. The list is the layout, as in a project.
export default function Layout({ children }: { children: ReactNode }) {
  const ws = useWorkspaceSlug();
  const team = useRouteTeam();
  return (
    team && (
      <RunnerQueuePage
        scope={teamQueueScope(ws, team)}
        emptyAction={<TeamRunsFirstAgent teamId={team.id} />}
      >
        {children}
      </RunnerQueuePage>
    )
  );
}
