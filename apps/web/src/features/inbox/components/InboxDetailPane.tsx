'use client';

import { useTranslations } from 'next-intl';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { useShell } from '@/context/shellContext';
import PageSkeleton from '@/components/common/skeleton/PageSkeleton';
import InboxDetail from './InboxDetail';

// The right side of the inbox. The selected notification opens in the Shell's project,
// so in the inbox of the workspace it waits for the Shell to load the project it was
// focused on. A page of a team's own Docs or of the workspace's needs no project.
export default function InboxDetailPane({
  notification,
  isMobile,
  onClose,
}: {
  notification: Notification | null;
  isMobile: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('inbox');
  const { project } = useShell();

  if (!notification) {
    return (
      <div className="hidden flex-1 items-center justify-center text-sm text-muted-foreground md:flex">
        {t('selectNotification')}
      </div>
    );
  }
  const own = notification.projectId === null;
  if (!own && project?.project.id !== notification.projectId) return <PageSkeleton />;
  return (
    <InboxDetail
      // A document is keyed by the notification: whether its comments open is read when
      // it mounts.
      key={
        notification.documentId != null ? `notification-${notification.id}` : notification.issueId
      }
      project={own ? null : project}
      notification={notification}
      isMobile={isMobile}
      onBack={onClose}
      onDeleted={onClose}
    />
  );
}
