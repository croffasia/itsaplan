'use client';

import DiscussionThread from '@/components/common/discussion/DiscussionThread';
import { useDiscussionQuery } from '@/services/discussions.service';

// The initiative's comments, with those of its issues, as the chat Discussions shows.
export default function InitiativeDiscussion({
  initiativeId,
  workspaceId,
}: {
  initiativeId: number;
  workspaceId: number;
}) {
  const discussion = useDiscussionQuery({ kind: 'initiative', id: initiativeId }).data;

  return (
    <div className="flex h-[32rem] flex-col @4xl:h-auto @4xl:min-h-0 @4xl:flex-1">
      {discussion && <DiscussionThread discussion={discussion} workspaceId={workspaceId} flush />}
    </div>
  );
}
