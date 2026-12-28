'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useShell } from '@/context/shellContext';
import { issuePath, projectPath } from '@/utils/paths';
import { useExitOnEscape } from '@/hooks/useExitOnEscape';
import { usePermissions } from '@/hooks/usePermissions';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useHistoryScrollRestoration } from '@/hooks/useHistoryScrollRestoration';
import { useIssueBySeqQuery, useIssueQuery } from '@/services/issues.service';
import { useProjectsQuery } from '@/services/projects.service';
import WorkItemsNoAccess from '@/components/common/page/WorkItemsNoAccess';
import IssueDetailContent from './components/detail/IssueDetailContent';
import IssueDetailSkeleton from './components/detail/IssueDetailSkeleton';
import { useIssueTitle } from './hooks/useIssueTitle';
import { useCommentHash } from './hooks/useCommentHash';
import { useTranslations } from 'next-intl';

// The full-page issue view (/:workspace/:team/issue/:identifier), rendered inside the Shell
// layout. The URL carries the issue identifier, resolved to the issue here; the
// project comes from the Shell. Escape returns to the work items view.
export default function IssueViewPage() {
  const t = useTranslations('issue');
  const router = useRouter();
  const { project } = useShell();
  const seq = useShellRoute().routeIssueSeq;
  const commentId = useCommentHash();
  const { can } = usePermissions();

  const exit = () =>
    project && router.push(projectPath(project.project.workspaceSlug, project.project.ref));
  useExitOnEscape(exit);

  const issueQuery = useIssueBySeqQuery(project?.project.ref ?? null, seq);
  // The detail refreshes the issue by its id, so a move while the page is open shows in it.
  const issue = useIssueQuery(issueQuery.data?.id ?? null).data ?? issueQuery.data;
  const currentIssuePath =
    project && seq != null
      ? issuePath(project.project.workspaceSlug, project.project.ref, seq)
      : null;
  const scrollRestorationProps = useHistoryScrollRestoration({ pathname: currentIssuePath });

  // The identifier of an issue that moved to another project resolves to it; the page
  // replaces it with the identifier the issue has now.
  const { data: projects } = useProjectsQuery();
  const moved = !!issue && !!project && issue.projectId !== project.project.id;
  const movedTo = moved ? projects?.find((p) => p.id === issue.projectId) : undefined;
  useEffect(() => {
    if (movedTo && issue)
      router.replace(
        issuePath(movedTo.workspaceSlug, movedTo.ref, issue.sequenceNumber) + window.location.hash,
      );
  }, [movedTo, issue, router]);
  useIssueTitle(moved || issueQuery.isError ? null : (issue?.id ?? null), 'page');

  if (!project) return null;
  if (!can('work_items', 'read')) return <WorkItemsNoAccess />;

  // The Properties sidebar is positioned against this non-scrolling frame, not the
  // viewport, so a notice strip above the page moves it down with the page.
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div {...scrollRestorationProps} className="flex-1 overflow-y-auto">
        <div className="flex flex-col px-8 py-6 xl:px-12">
          {issue && !moved ? (
            <IssueDetailContent
              project={project}
              issueId={issue.id}
              layout="page"
              onDeleted={exit}
              commentId={commentId}
            />
          ) : issueQuery.isLoading || (moved && (!projects || movedTo)) ? (
            <IssueDetailSkeleton />
          ) : (
            <div className="py-6 text-sm text-muted-foreground">{t('notFound')}</div>
          )}
        </div>
      </div>
    </div>
  );
}
