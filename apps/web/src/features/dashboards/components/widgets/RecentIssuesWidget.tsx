import { useMemo } from 'react';
import { useFilterDay } from '@/hooks/useFilterDay';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { homeSectionPath, issuePath, projectPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { formatShortDate } from '@/utils/dates';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { EMPTY_FILTER_SET, applyFilters, isActiveFilterSet, type FilterSet } from '@/utils/filters';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { projectOfIssue } from '@/utils/mergedProjects';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { Skeleton } from '@/components/ui/skeleton';
import WidgetEmpty from './WidgetEmpty';
import WidgetMore from './WidgetMore';

// Recent issues filtered by the same board filter set (status, assignee, priority,
// labels, dates, custom fields) and sorted by created or updated time. Both the
// filter and the sort are configured settings (edited from the header settings
// popover, see RecentIssuesWidgetSettings) — the view is static. Filtering runs
// client-side over the project's already-loaded issues, so it stays in sync with
// the board. Under the list, how many more match, with a link to the board.
export default function RecentIssuesWidget({ config }: { config: WidgetConfig }) {
  const t = useTranslations('dashboards.recentIssues');
  const ws = useWorkspaceSlug();
  const priorityLabel = usePriorityLabel();
  const { project } = useShell();
  const sort = config.sort ?? 'created';
  const limit = config.limit ?? 10;
  const filters: FilterSet = config.filters ?? EMPTY_FILTER_SET;
  const today = useFilterDay(filters);

  const matched = useMemo(() => {
    if (!project) return [];
    return [...applyFilters(project.issues, filters, project, today?.day)].sort((a, b) =>
      sort === 'updated'
        ? b.updatedAt.localeCompare(a.updatedAt)
        : b.createdAt.localeCompare(a.createdAt),
    );
  }, [project, filters, sort, today]);
  const issues = matched.slice(0, limit);

  const columnById = useMemo(
    () => new Map((project?.columns ?? []).map((c) => [c.id, c])),
    [project],
  );

  if (!project) return <Skeleton className="h-40 w-full" />;

  const caption = [
    sort === 'updated' ? t('captionUpdated') : t('captionCreated'),
    isActiveFilterSet(filters) ? t('filterCount', { count: filters.conditions.length }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-xs text-muted-foreground">{caption}</p>

      {issues.length === 0 ? (
        <WidgetEmpty>{t('empty')}</WidgetEmpty>
      ) : (
        <ul className="space-y-0.5">
          {issues.map((issue) => {
            const column = columnById.get(issue.columnId);
            return (
              <li key={issue.id}>
                <Link
                  href={issuePath(
                    ws,
                    projectOfIssue(project, issue.projectId).project.ref,
                    issue.sequenceNumber,
                  )}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: column?.color ?? '#6b7280' }}
                    title={column?.name}
                  />
                  {issue.source && <ActorSourceIcon source={issue.source} />}
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {issue.identifier}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                  {issue.priority && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {priorityLabel(issue.priority)}
                    </span>
                  )}
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatShortDate(sort === 'updated' ? issue.updatedAt : issue.createdAt)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <WidgetMore
        count={matched.length - issues.length}
        href={project.merged ? homeSectionPath(ws, 'boards') : projectPath(ws, project.project.ref)}
      />
    </div>
  );
}
