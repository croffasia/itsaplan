'use client';

import DiscussionThread from '@/components/common/discussion/DiscussionThread';
import { useDiscussionQuery } from '@/services/discussions.service';

// A notification about a comment on an initiative opens the initiative's discussion.
export default function InboxInitiative({
  initiativeId,
  workspaceId,
}: {
  initiativeId: number;
  workspaceId: number;
}) {
  const discussion = useDiscussionQuery({ kind: 'initiative', id: initiativeId }).data;
  if (!discussion) return null;
  return <DiscussionThread discussion={discussion} workspaceId={workspaceId} />;
}
