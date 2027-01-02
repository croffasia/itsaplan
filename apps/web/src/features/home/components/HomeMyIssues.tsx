import { useTranslations } from 'next-intl';
import { daysLeft } from '@/utils/cycleDates';
import { coversProjects } from '@/utils/homeScope';
import type { HomeTabProps } from '@/utils/homeTabs';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useDueText } from '../hooks/useDueText';
import { useMyOpenIssuesQuery } from '../services/home.service';
import { homeDue, type HomeDue } from '../utils/homeDue';
import { useRunningCycles } from '../hooks/useRunningCycles';
import { homeIssueRow } from '../utils/homeIssueRow';
import HomeEmpty from './HomeEmpty';
import HomeIssueRow from './HomeIssueRow';
import HomeIssuePager from './HomeIssuePager';
import HomeListGroup from './HomeListGroup';
import { useShell } from '@/context/shellContext';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

const GROUPS: HomeDue[] = ['overdue', 'today', 'thisWeek', 'later', 'none'];

// The user's open issues: first those in a running cycle, a group per cycle that ends soonest
// first, then the rest grouped by when they are due, soonest first.
export default function HomeMyIssues({ user, projectIds, dates }: HomeTabProps) {
  const t = useTranslations('home.myIssues');
  const tCycles = useTranslations('cycles');
  const ws = useWorkspaceSlug();
  const openIssue = useShell().onOpenHomeIssue;
  const dueText = useDueText();
  const query = useMyOpenIssuesQuery(user.id, projectIds);
  const running = useRunningCycles();

  if (query.isPending || running.isLoading) {
    if (!coversProjects(projectIds)) return <HomeEmpty text={t('empty')} />;
    return <ListSkeleton rows={5} />;
  }
  const { today, weekEnd } = dates;
  const issues = (query.data ?? [])
    .map((issue) => ({ issue, due: homeDue(issue.dueDate, today, weekEnd) }))
    .sort((a, b) => (a.issue.dueDate ?? '').localeCompare(b.issue.dueDate ?? ''));
  if (!issues.length && !query.isError) return <HomeEmpty text={t('empty')} />;

  const cycleOf = (one: (typeof issues)[number]) =>
    one.issue.cycleId == null ? undefined : running.cycles.get(one.issue.cycleId);
  const row = ({ issue, due }: (typeof issues)[number]) => (
    <HomeIssueRow
      key={issue.id}
      {...homeIssueRow(ws, issue)}
      meta={dueText(due, issue.dueDate)}
      danger={due === 'overdue'}
      onOpenPanel={() => openIssue(issue.projectRef, issue.id)}
    />
  );
  const cycles = [...new Set(issues.map(cycleOf).filter((c) => c !== undefined))].sort((a, b) =>
    a.endDate.localeCompare(b.endDate),
  );
  const groups = [
    ...cycles.map((cycle) => ({
      key: `cycle:${cycle.id}`,
      title: t('cycle', {
        cycle: [cycle.projectName ?? cycle.teamName, cycle.name].join(' › '),
        left: tCycles('daysLeft', { days: daysLeft(cycle) }),
      }),
      rows: issues.filter((one) => cycleOf(one) === cycle).map(row),
    })),
    ...GROUPS.map((group) => ({
      key: group,
      title: t(group),
      rows: issues.filter((one) => one.due === group && !cycleOf(one)).map(row),
    })),
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="flex flex-col">
      {groups.map((group) => (
        <HomeListGroup key={group.key} title={group.title} rows={group.rows} />
      ))}
      <HomeIssuePager queries={[query]} />
    </div>
  );
}
