import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useDiscussionsQuery } from '@/services/discussions.service';
import { DISCUSSION_GROUPS, discussionGroup } from '@/utils/discussionGroup';
import HomeDiscussionRow from './HomeDiscussionRow';
import HomeEmpty from './HomeEmpty';
import HomeListGroup from './HomeListGroup';

const SHOWN = 10;

// The discussions of the workspace with the newest messages, in the sections Discussions uses:
// those with something unread on top, the rest by the day of their last message.
export default function HomeDiscussions() {
  const t = useTranslations('discussions');
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const query = useDiscussionsQuery(workspaceId, '');
  const latest = query.data?.pages[0]?.items ?? [];
  const items = [
    ...latest.filter((item) => item.unread > 0),
    ...latest.filter((item) => item.unread === 0),
  ].slice(0, SHOWN);

  if (query.isPending) return <ListSkeleton rows={5} />;
  if (items.length === 0) return <HomeEmpty text={t('empty.title')} />;
  const now = new Date();
  return (
    <div className="flex flex-col">
      {DISCUSSION_GROUPS.map((group) => {
        const rows = items.filter((item) => discussionGroup(item, now) === group);
        if (rows.length === 0) return null;
        return (
          <HomeListGroup
            key={group}
            title={t(`groups.${group}`)}
            rows={rows.map((item) => (
              <HomeDiscussionRow key={`${item.kind}:${item.id}`} item={item} />
            ))}
          />
        );
      })}
    </div>
  );
}
