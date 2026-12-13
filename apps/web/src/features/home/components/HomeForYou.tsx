import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { toDateStr } from '@/utils/dates';
import { coversProjects } from '@/utils/homeScope';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useNotificationsQuery, useSetNotificationRead } from '@/services/notifications.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useDueText } from '../hooks/useDueText';
import { useMyDueIssuesQuery } from '../services/home.service';
import { homeDue, weekEndOf } from '../utils/homeDue';
import { homeIssueRow } from '../utils/homeIssueRow';
import { homeMentions } from '../utils/homeMentions';
import HomeEmpty from './HomeEmpty';
import HomeIssueRow from './HomeIssueRow';
import HomeListGroup from './HomeListGroup';

const MENTIONS = { types: ['mentioned' as const], includeRead: false };

// What needs the user now. Waiting for them: their open issues past due, and the issues
// they are mentioned in and have not read. Then their issues due today and this week.
export default function HomeForYou({
  userId,
  projectIds,
  refs,
  onOpenIssue,
}: {
  userId: string;
  projectIds: number[] | null;
  refs: Map<number, string>;
  onOpenIssue: (projectRef: string, issueId: number) => void;
}) {
  const t = useTranslations('home.forYou');
  const ws = useWorkspaceSlug();
  const tEvent = useTranslations('inbox.event');
  const dueText = useDueText();
  const markRead = useSetNotificationRead();
  const now = new Date();
  const today = toDateStr(now);
  const weekEnd = weekEndOf(now);
  const due = useMyDueIssuesQuery(userId, projectIds, weekEnd);
  const unread = useNotificationsQuery(projectIds, MENTIONS);
  // The tab's count covers every unread mention, so the list reads them all.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = unread;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (due.isPending || unread.isPending) {
    if (!coversProjects(projectIds)) return <HomeEmpty text={t('empty')} />;
    return <ListSkeleton rows={5} />;
  }
  const issues = (due.data ?? []).map((issue) => ({
    issue,
    due: homeDue(issue.dueDate, today, weekEnd),
  }));
  const mentions = homeMentions(
    unread.data?.pages.flatMap((page) => page.items) ?? [],
    new Set(issues.map(({ issue }) => issue.id)),
  ).filter(({ latest }) => refs.has(latest.projectId));
  const dueRows = (group: 'overdue' | 'today' | 'thisWeek') =>
    issues
      .filter((one) => one.due === group)
      .map(({ issue, due }) => (
        <HomeIssueRow
          key={issue.id}
          {...homeIssueRow(ws, issue)}
          meta={dueText(due, issue.dueDate, true)}
          danger={due === 'overdue'}
          wide
          onOpenPanel={() => onOpenIssue(issue.projectRef, issue.id)}
        />
      ));
  const groups = [
    {
      key: 'waiting',
      rows: [
        ...dueRows('overdue'),
        ...mentions.map(({ latest: n, ids }) => (
          <HomeIssueRow
            key={`mention:${n.issueId}`}
            href={issuePath(ws, refs.get(n.projectId)!, n.issueSeq!)}
            stateType={n.issueStateType ?? 'unstarted'}
            color="currentColor"
            identifier={`${n.projectKey}-${n.issueSeq}`}
            title={n.issueTitle ?? ''}
            meta={t('mentioned', { who: n.actorName ?? tEvent('someone') })}
            wide
            onOpen={() => ids.forEach((id) => markRead.mutate({ id, read: true }))}
            onOpenPanel={() => onOpenIssue(refs.get(n.projectId)!, n.issueId!)}
          />
        )),
      ],
    },
    { key: 'today', rows: dueRows('today') },
    { key: 'thisWeek', rows: dueRows('thisWeek') },
  ] as const;

  if (groups.every((group) => group.rows.length === 0)) return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <HomeListGroup key={group.key} title={t(group.key)} rows={group.rows} />
        ))}
    </div>
  );
}
