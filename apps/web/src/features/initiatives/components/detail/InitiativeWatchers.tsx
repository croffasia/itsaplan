'use client';

import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import WatchToggle from '@/components/common/watchers/WatchToggle';
import { useDiscussionQuery, useSetDiscussionFollowing } from '@/services/discussions.service';

// Who watches the initiative, and the viewer's own Watch or Unwatch. A watcher hears about its
// new comments in Discussions.
export default function InitiativeWatchers({ initiativeId }: { initiativeId: number }) {
  const t = useTranslations('initiatives.watchers');
  const ref = { kind: 'initiative', id: initiativeId } as const;
  const discussion = useDiscussionQuery(ref).data;
  const setFollowing = useSetDiscussionFollowing(ref);
  const viewerId = useSession().data?.user.id ?? null;

  return (
    <section aria-labelledby="initiative-watchers">
      <h2
        id="initiative-watchers"
        className="flex h-7 items-center text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        {t('title')}
      </h2>
      {discussion && (
        <div className="mt-2">
          <WatchToggle
            watching={discussion.following}
            watchers={discussion.participants}
            viewerId={viewerId}
            disabled={setFollowing.isPending}
            onToggle={() => setFollowing.mutate(!discussion.following)}
          />
        </div>
      )}
    </section>
  );
}
