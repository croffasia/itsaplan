'use client';

import WorkspaceAgentSkillsSection from '@/features/teams/components/workspace/WorkspaceAgentSkillsSection';
import { useRouteWorkspaceId } from '@/features/teams/hooks/useRouteWorkspaceId';

export default function Page() {
  const workspaceId = useRouteWorkspaceId();
  return (
    workspaceId !== null && (
      <WorkspaceAgentSkillsSection key={workspaceId} workspaceId={workspaceId} />
    )
  );
}
