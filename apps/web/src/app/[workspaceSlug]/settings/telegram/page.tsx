'use client';

import WorkspaceTelegramSection from '@/features/teams/components/workspace/WorkspaceTelegramSection';
import { useRouteWorkspaceId } from '@/features/teams/hooks/useRouteWorkspaceId';

export default function Page() {
  const workspaceId = useRouteWorkspaceId();
  return workspaceId !== null && <WorkspaceTelegramSection workspaceId={workspaceId} />;
}
