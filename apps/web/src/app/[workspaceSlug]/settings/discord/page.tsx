'use client';

import WorkspaceDiscordSection from '@/features/teams/components/workspace/WorkspaceDiscordSection';
import { useRouteWorkspaceId } from '@/features/teams/hooks/useRouteWorkspaceId';

export default function Page() {
  const workspaceId = useRouteWorkspaceId();
  return workspaceId !== null && <WorkspaceDiscordSection workspaceId={workspaceId} />;
}
