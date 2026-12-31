'use client';

import { useWorkspaceDiscordSettingsQuery } from '@/services/workspaces.service';
import LoadFailed from '@/components/common/page/LoadFailed';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceDiscordForm from './WorkspaceDiscordForm';

// Where the workspace's projects send Discord notifications: through the instance
// application set up in god mode, or through an application of the workspace's own.
export default function WorkspaceDiscordSection({ workspaceId }: { workspaceId: number }) {
  const query = useWorkspaceDiscordSettingsQuery(workspaceId);
  const settings = query.data;
  if (query.isLoadingError) return <LoadFailed onRetry={() => void query.refetch()} />;
  if (!settings) return <SectionPageSkeleton rows={2} />;
  return <WorkspaceDiscordForm workspaceId={workspaceId} settings={settings} />;
}
