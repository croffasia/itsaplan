'use client';

import { useWorkspaceNotificationSettingsQuery } from '@/services/workspaces.service';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceTelegramForm from './WorkspaceTelegramForm';

// Which Telegram bot the workspace's projects send notifications through: the instance's, or
// the workspace's own.
export default function WorkspaceTelegramSection({ workspaceId }: { workspaceId: number }) {
  const settings = useWorkspaceNotificationSettingsQuery(workspaceId).data;
  if (!settings) return <SectionPageSkeleton rows={2} />;
  // Keyed because taking over a team's settings replaces what the form started from.
  return (
    <WorkspaceTelegramForm
      key={String(settings.saved)}
      workspaceId={workspaceId}
      settings={settings}
    />
  );
}
