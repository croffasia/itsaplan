import { useTranslations } from 'next-intl';
import { toDateStr } from '@/utils/dates';
import { coversProjects } from '@/utils/homeScope';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useDueText } from '../hooks/useDueText';
import { useMyOpenIssuesQuery } from '../services/home.service';
import { homeDue, weekEndOf, type HomeDue } from '../utils/homeDue';
import { homeIssueRow } from '../utils/homeIssueRow';
import HomeEmpty from './HomeEmpty';
import HomeIssueRow from './HomeIssueRow';
import HomeListGroup from './HomeListGroup';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

const GROUPS: HomeDue[] = ['overdue', 'today', 'thisWeek', 'later', 'none'];

// The user's open issues, grouped by when they are due, soonest first.
export default function HomeMyIssues({
  userId,
  projectIds,
  onOpenIssue,
}: {
  userId: string;
  projectIds: number[] | null;
  onOpenIssue: (projectRef: string, issueId: number) => void;
}) {
  const t = useTranslations('home.myIssues');
  const ws = useWorkspaceSlug();
  const dueText = useDueText();
  const query = useMyOpenIssuesQuery(userId, projectIds);

  if (query.isPending) {
    if (!coversProjects(projectIds)) return <HomeEmpty text={t('empty')} />;
    return <ListSkeleton rows={5} />;
  }
  const now = new Date();
  const today = toDateStr(now);
  const weekEnd = weekEndOf(now);
  const issues = (query.data ?? [])
    .map((issue) => ({ issue, due: homeDue(issue.dueDate, today, weekEnd) }))
    .sort((a, b) => (a.issue.dueDate ?? '').localeCompare(b.issue.dueDate ?? ''));
  if (!issues.length) return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {GROUPS.map((group) => {
        const rows = issues.filter((one) => one.due === group);
        if (!rows.length) return null;
        return (
          <HomeListGroup
            key={group}
            title={t(group)}
            rows={rows.map(({ issue, due }) => (
              <HomeIssueRow
                key={issue.id}
                {...homeIssueRow(ws, issue)}
                meta={dueText(due, issue.dueDate)}
                danger={due === 'overdue'}
                onOpenPanel={() => onOpenIssue(issue.projectRef, issue.id)}
              />
            ))}
          />
        );
      })}
    </div>
  );
}
