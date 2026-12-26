'use client';

import type { ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { useTeam } from '@/services/teams.service';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import { projectPlace } from '@/utils/dialogPlace';
import { notificationSpaceKey } from '@/utils/inboxNotification';
import DocumentSpaceView from '@/features/documents/components/page/DocumentSpaceView';
import IssueDetailContent from '@/features/issue/components/detail/IssueDetailContent';
import InboxDetailHeader from './InboxDetailHeader';
import InboxInitiative from './InboxInitiative';
import InboxJoinRequest from './InboxJoinRequest';

// The issue, the page, the initiative's discussion or the request to join of the selected
// notification. On a narrow screen it takes the whole inbox and returns to the list through the
// back button; on a wide one it is the right pane next to the list. A page comment notification
// opens its thread. `project` is the notification's own, null for a page of a team's own Docs or
// of the workspace's.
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
  const team = useTeam(notification.documentTeamId ?? 0);

  let content: ReactNode = null;
  if (notification.joinRequestId != null) {
    content = <InboxJoinRequest id={notification.joinRequestId} />;
  } else if (notification.initiativeId != null) {
    content = (
      <InboxInitiative
        initiativeId={notification.initiativeId}
        workspaceId={notification.workspaceId}
      />
    );
  } else if (notification.documentId != null) {
    content = (
      <div className="flex min-h-0 flex-1">
        <DialogPlaceProvider value={project ? projectPlace(project.project) : team && { team }}>
          <DocumentSpaceView
            spaceKey={notificationSpaceKey(notification, projectRef ?? '')}
            documentId={notification.documentId}
            commentId={notification.documentCommentId}
            onDeleted={onDeleted}
          />
        </DialogPlaceProvider>
      </div>
    );
  } else if (project) {
    content = (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6 xl:px-10">
        <IssueProjectProvider project={project}>
          <IssueDetailContent
            project={project}
            issueId={notification.issueId!}
            layout={isMobile ? 'panel' : 'split'}
            onDeleted={onDeleted}
            commentId={notification.issueCommentId}
          />
        </IssueProjectProvider>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <InboxDetailHeader
        refs={{ project: projectRef, team: team?.ref }}
        notification={notification}
        isMobile={isMobile}
        onBack={onBack}
      />
      {content}
    </div>
  );
}
