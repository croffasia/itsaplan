import { Fragment } from 'react';
import { ChevronRight } from 'lucide-react';
import type { IssueRef } from '@/lib/api/endpoints/issues';
import { issuePath, projectPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useIsMobile } from '@/hooks/use-mobile';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import IssueLink from '@/components/common/IssueLink';
import IssueSavedNote from '@/components/common/IssueSavedNote';
import IssueBreadcrumbProject from '@/components/layout/IssueBreadcrumbProject';
import IssueBreadcrumbHidden from '@/components/layout/IssueBreadcrumbHidden';

// The header title of an issue: project › issue identifier, with the identifiers of the issues
// above it in between when the issue is a subtask. Their titles open as tooltips, so a subtask's
// header stays as short as any other. A deep subtask shows the top issue and its nearest
// parents, two on a page and one in the side panel or on a phone; the ones between fold into
// "…". The issue's own identifier never shrinks; the row clips what does not fit, so it cannot
// run over the side panel's buttons on a phone.
export default function IssueBreadcrumb({
  projectKey,
  projectName,
  showProject = true,
  identifier,
  issueId,
  ancestors,
  compact = false,
}: {
  projectKey: string | null;
  projectName: string;
  showProject?: boolean;
  identifier: string | null;
  issueId: number | null;
  ancestors: IssueRef[];
  compact?: boolean;
}) {
  const ws = useWorkspaceSlug();
  const mobile = useIsMobile();
  const nearest = compact || mobile ? 1 : 2;
  const folded = ancestors.length > nearest + 1;
  const hidden = folded ? ancestors.slice(1, -nearest) : [];
  const shown = folded ? [ancestors[0], ...ancestors.slice(-nearest)] : ancestors;
  return (
    <span className="flex min-w-0 items-center gap-1.5 overflow-x-clip">
      {showProject && (
        <>
          <IssueBreadcrumbProject
            href={projectKey ? projectPath(ws, projectKey) : '/'}
            name={projectName}
          />
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
        </>
      )}
      {projectKey &&
        shown.map((ancestor, index) => (
          <Fragment key={ancestor.id}>
            {index === 1 && hidden.length > 0 && (
              <>
                <IssueBreadcrumbHidden projectKey={projectKey} ancestors={hidden} />
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
              </>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <IssueLink
                  issueId={ancestor.id}
                  href={issuePath(ws, projectKey, ancestor.sequenceNumber)}
                  className="truncate text-muted-foreground hover:text-foreground"
                >
                  {ancestor.identifier}
                </IssueLink>
              </TooltipTrigger>
              <TooltipContent dir="auto" className="max-w-sm wrap-anywhere">
                {ancestor.title}
              </TooltipContent>
            </Tooltip>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
          </Fragment>
        ))}
      <span className="shrink-0 font-medium">{identifier ?? '…'}</span>
      {issueId != null && <IssueSavedNote issueId={issueId} className="ms-1 shrink-0" />}
    </span>
  );
}
