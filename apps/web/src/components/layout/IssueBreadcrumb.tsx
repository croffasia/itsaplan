import { Fragment } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { IssueRef } from '@/lib/api/endpoints/issues';
import { issuePath, projectPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import IssueSavedNote from '@/components/common/IssueSavedNote';
import IssueBreadcrumbProject from '@/components/layout/IssueBreadcrumbProject';

// The header title of an issue: project › issue identifier, with the identifiers of every issue
// above it in between when the issue is a subtask. Their titles open as tooltips, so a subtask's
// header stays as short as any other. The issue's own identifier never shrinks; the row clips
// what does not fit, so it cannot run over the side panel's buttons on a phone.
export default function IssueBreadcrumb({
  projectKey,
  projectName,
  showProject = true,
  identifier,
  issueId,
  ancestors,
}: {
  projectKey: string | null;
  projectName: string;
  showProject?: boolean;
  identifier: string | null;
  issueId: number | null;
  ancestors: IssueRef[];
}) {
  const ws = useWorkspaceSlug();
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
        ancestors.map((ancestor) => (
          <Fragment key={ancestor.id}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href={issuePath(ws, projectKey, ancestor.sequenceNumber)}
                  className="truncate text-muted-foreground hover:text-foreground"
                >
                  {ancestor.identifier}
                </Link>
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
