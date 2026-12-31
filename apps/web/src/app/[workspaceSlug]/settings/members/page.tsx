'use client';

import WorkspaceMembersSection from '@/features/teams/components/workspace/WorkspaceMembersSection';
import { useRouteWorkspaceId } from '@/features/teams/hooks/useRouteWorkspaceId';

export default function Page() {
  const workspaceId = useRouteWorkspaceId();
  return (
    workspaceId !== null && <WorkspaceMembersSection key={workspaceId} workspaceId={workspaceId} />
  );
}
