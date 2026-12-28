'use client';

import { useTranslations } from 'next-intl';
import type { DiscussionRef } from '@/lib/api/endpoints/discussions';
import DiscussionThread from '@/components/common/discussion/DiscussionThread';
import { EmptyState } from '@/components/common/page/EmptyState';
import { useDiscussionQuery } from '@/services/discussions.service';
import DiscussionsHeader from './DiscussionsHeader';
import DiscussionsPreview from './DiscussionsPreview';

// The open discussion: its title bar, the object pinned above the chat, and the chat.
export default function DiscussionsDetail({
  discussionRef,
  workspaceId,
  onBack,
}: {
  discussionRef: DiscussionRef;
  workspaceId: number;
  onBack: () => void;
}) {
  const t = useTranslations('discussions');
  const query = useDiscussionQuery(discussionRef);
  const discussion = query.data;

  if (query.isError)
    return <EmptyState title={t('missing.title')} description={t('missing.description')} />;
  if (!discussion) return null;
  return (
    <>
      <DiscussionsHeader discussion={discussion} onBack={onBack} />
      <DiscussionsPreview discussion={discussion} />
      <DiscussionThread
        key={`${discussion.kind}-${discussion.id}`}
        discussion={discussion}
        workspaceId={workspaceId}
      />
    </>
  );
}
