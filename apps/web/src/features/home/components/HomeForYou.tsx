import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { toDateStr } from '@/utils/dates';
import { coversProjects } from '@/utils/homeScope';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useNotificationsQuery, useSetNotificationRead } from '@/services/notifications.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import Avatar from '@/components/common/Avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useDueText } from '../hooks/useDueText';
import { useMyCycleEndingIssuesQuery, useMyDueIssuesQuery } from '../services/home.service';
import { useRunningCycles } from '../hooks/useRunningCycles';
import { cycleEndWindow, homeDue, weekEndOf } from '../utils/homeDue';
import { homeIssueRow } from '../utils/homeIssueRow';
import { homeMentions } from '../utils/homeMentions';
import HomeEmpty from './HomeEmpty';
import HomeIssueRow from './HomeIssueRow';
import HomeIssuePager from './HomeIssuePager';
import HomeListGroup from './HomeListGroup';

const MENTIONS = { types: ['mentioned' as const], includeRead: false };

// What needs the user now. Waiting for them: their open issues past due or in a cycle that
// ends today or tomorrow, and the issues they are mentioned in and have not read. Then their
// issues due today and this week. An issue shows once, in the first of these it falls in.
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
  const tTypes = useTranslations('inbox.types');
  const dueText = useDueText();
  const markRead = useSetNotificationRead();
  const now = new Date();
  const today = toDateStr(now);
  const weekEnd = weekEndOf(now);
  const cycleEnd = cycleEndWindow(now);
  const due = useMyDueIssuesQuery(userId, projectIds, weekEnd);
  const ending = useMyCycleEndingIssuesQuery(userId, projectIds, cycleEnd);
  const running = useRunningCycles();
  const unread = useNotificationsQuery(projectIds && { projectIds }, MENTIONS);
  // The tab's count covers every unread mention, so the list reads them all.
  const { isFetching, isError, fetchNextPage } = unread;
  const nextCursor = unread.data?.pages.at(-1)?.nextCursor;
  useEffect(() => {
    if (nextCursor && !isFetching && !isError) void fetchNextPage();
  }, [nextCursor, isFetching, isError, fetchNextPage]);

  if (due.isPending || ending.isPending || unread.isPending || running.isLoading) {
    if (!coversProjects(projectIds)) return <HomeEmpty text={t('empty')} />;
    return <ListSkeleton rows={5} />;
  }
  const dated = (due.data ?? []).map((issue) => ({
    issue,
    due: homeDue(issue.dueDate, today, weekEnd),
  }));
  const overdue = new Set(dated.filter((one) => one.due === 'overdue').map((one) => one.issue.id));
  const inEndingCycle = (ending.data ?? []).filter((issue) => !overdue.has(issue.id));
  const endingIds = new Set(inEndingCycle.map((issue) => issue.id));
  const issues = dated.filter((one) => !endingIds.has(one.issue.id));
  const mentions = homeMentions(
    unread.data?.pages.flatMap((page) => page.items) ?? [],
    new Set([...issues.map(({ issue }) => issue.id), ...endingIds]),
  ).filter(({ latest }) => latest.projectId !== null && refs.has(latest.projectId));
  // When the cycle ends, by its end date; one the running list does not hold ends soon.
  const cycleEnds = (cycleId: number | null) => {
    const endDate = cycleId == null ? undefined : running.cycles.get(cycleId)?.endDate;
    if (endDate === cycleEnd.from) return 'today';
    if (endDate === cycleEnd.to) return 'tomorrow';
    return 'other';
  };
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
        ...inEndingCycle.map((issue) => {
          const when = cycleEnds(issue.cycleId);
          return (
            <HomeIssueRow
              key={issue.id}
              {...homeIssueRow(ws, issue)}
              meta={t('cycleEnds', { when })}
              danger={when === 'today'}
              wide
              onOpenPanel={() => onOpenIssue(issue.projectRef, issue.id)}
            />
          );
        }),
        ...mentions.map(({ latest: n, ids }) => (
          <HomeIssueRow
            key={`mention:${n.issueId}`}
            href={issuePath(ws, refs.get(n.projectId!)!, n.issueSeq!)}
            stateType={n.issueStateType ?? 'unstarted'}
            color="currentColor"
            identifier={`${n.projectKey}-${n.issueSeq}`}
            title={n.issueTitle ?? ''}
            meta={
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="flex items-center justify-end gap-1.5">
                    <Avatar
                      name={n.actorName ?? tEvent('someone')}
                      image={n.actorImage}
                      className="size-4 text-[8px]"
                    />
                    <span className="truncate">{tTypes('mentioned')}</span>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {t('mentioned', { who: n.actorName ?? tEvent('someone') })}
                </TooltipContent>
              </Tooltip>
            }
            wide
            onOpen={() => ids.forEach((id) => markRead.mutate({ id, read: true }))}
            onOpenPanel={() => onOpenIssue(refs.get(n.projectId!)!, n.issueId!)}
          />
        )),
      ],
    },
    { key: 'today', rows: dueRows('today') },
    { key: 'thisWeek', rows: dueRows('thisWeek') },
  ] as const;

  if (
    !due.isError &&
    !ending.isError &&
    !unread.isError &&
    groups.every((group) => group.rows.length === 0)
  )
    return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <HomeListGroup key={group.key} title={t(group.key)} rows={group.rows} />
        ))}
      <HomeIssuePager queries={[due, ending]} mentions={unread} />
    </div>
  );
}
