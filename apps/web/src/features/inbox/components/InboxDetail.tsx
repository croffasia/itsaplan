'use client';

import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { useTeam } from '@/services/teams.service';
import { notificationSpaceKey } from '@/utils/inboxNotification';
import DocumentSpaceView from '@/features/documents/components/page/DocumentSpaceView';
import IssueDetailContent from '@/features/issue/components/detail/IssueDetailContent';
import InboxDetailHeader from './InboxDetailHeader';

// The issue or the page of the selected notification. On a narrow screen it takes the whole
// inbox and returns to the list through the back button; on a wide one it is the right pane next
// to the list. A page comment notification opens its thread. `project` is the notification's
// own, null for a page of a team's own Docs or of the workspace's.
export default function InboxDetail({
  project,
  notification,
  isMobile,
  onBack,
  onDeleted,
}: {
  project: ProjectDetail | null;
  notification: Notification;
  isMobile: boolean;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const projectRef = project?.project.ref;
  const teamRef = useTeam(notification.documentTeamId ?? 0)?.ref;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxDetailHeader
        refs={{ project: projectRef, team: teamRef }}
        notification={notification}
        isMobile={isMobile}
        onBack={onBack}
      />
      {notification.documentId != null ? (
        <div className="flex min-h-0 flex-1">
          <DocumentSpaceView
            spaceKey={notificationSpaceKey(notification, projectRef ?? '')}
            documentId={notification.documentId}
            commentId={notification.documentCommentId}
            onDeleted={onDeleted}
          />
        </div>
      ) : (
        project && (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6 xl:px-10">
            <IssueDetailContent
              project={project}
              issueId={notification.issueId!}
              layout={isMobile ? 'panel' : 'split'}
              onDeleted={onDeleted}
              commentId={notification.issueCommentId}
            />
          </div>
        )
      )}
    </div>
  );
}
