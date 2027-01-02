'use client';

import { useWorkspaceSlackSettingsQuery } from '@/services/workspaces.service';
import LoadFailed from '@/components/common/page/LoadFailed';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceSlackForm from './WorkspaceSlackForm';

// Where the workspace's projects send Slack notifications: through the instance app set
// up in god mode, or through an app of the workspace's own.
export default function WorkspaceSlackSection({ workspaceId }: { workspaceId: number }) {
  const query = useWorkspaceSlackSettingsQuery(workspaceId);
  const settings = query.data;
  if (query.isLoadingError) return <LoadFailed onRetry={() => void query.refetch()} />;
  if (!settings) return <SectionPageSkeleton rows={2} />;
  return <WorkspaceSlackForm workspaceId={workspaceId} settings={settings} />;
}
