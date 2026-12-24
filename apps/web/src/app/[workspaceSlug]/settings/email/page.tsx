'use client';

import WorkspaceEmailSection from '@/features/teams/components/workspace/WorkspaceEmailSection';
import { useRouteWorkspaceId } from '@/features/teams/hooks/useRouteWorkspaceId';

export default function Page() {
  const workspaceId = useRouteWorkspaceId();
  return workspaceId !== null && <WorkspaceEmailSection workspaceId={workspaceId} />;
}
