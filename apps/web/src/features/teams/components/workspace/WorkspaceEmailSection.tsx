'use client';

import { useWorkspaceNotificationSettingsQuery } from '@/services/workspaces.service';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceEmailForm from './WorkspaceEmailForm';

// How the workspace's projects send notification emails: through the instance's provider, or
// through one of the workspace's own.
export default function WorkspaceEmailSection({ workspaceId }: { workspaceId: number }) {
  const settings = useWorkspaceNotificationSettingsQuery(workspaceId).data;
  if (!settings) return <SectionPageSkeleton rows={2} />;
  // Keyed because taking over a team's settings replaces what the form started from.
  return (
    <WorkspaceEmailForm
      key={String(settings.saved)}
      workspaceId={workspaceId}
      settings={settings}
    />
  );
}
