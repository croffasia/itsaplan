import { useState } from 'react';
import { ArrowLeft, Maximize2, X } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueRelations } from '@/lib/api/endpoints/issues';
import IssueDetailContent from './IssueDetailContent';
import IssueBreadcrumb from '@/components/layout/IssueBreadcrumb';
import IssueActionsBar from '../actions/IssueActionsBar';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';

export interface IssueDetailFrameProps {
  project: ProjectDetail;
  showProject: boolean;
  issueId: number;
  onClose: () => void;
  // Passed the issue's project-scoped number so the host can open the page URL
  // (/acme/ops/issue/MKT-42); null while the issue is still loading.
  onExpand: (sequenceNumber: number | null) => void;
  // Returns to the issue shown before, when the host has one.
  onBack: (() => void) | null;
}

// The scrolling body of an issue opened over the project, under its header: the same in the
// side panel (IssueDetail) and the centered dialog (IssueDetailDialog).
export default function IssueDetailFrame({
  project,
  showProject,
  issueId,
  onClose,
  onExpand,
  onBack,
}: IssueDetailFrameProps) {
  const t = useTranslations('issue');
  const tCommon = useTranslations('common');
  const [issue, setIssue] = useState<IssueRelations | null>(null);

  return (
    // No padding at the top: the sticky header carries it, so it can sit flush against the
    // edge with nothing showing above it.
    <div className="flex h-full flex-col overflow-y-auto bg-card px-5 pt-0 pb-5 sm:px-8">
      {/* The header stays at the top while the body scrolls under it. Negative
        margins cancel the padding so its translucent, blurred backdrop spans the
        full width. */}
      <div className="sticky top-0 z-10 -mx-5 mb-3 flex items-center justify-between gap-2 bg-card/85 px-5 pt-5 pb-3 backdrop-blur-md sm:-mx-8 sm:px-8">
        <div className="flex min-w-0 items-center gap-1.5 text-sm">
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              className="-ms-1.5 size-7 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={onBack}
              aria-label={tCommon('back')}
              title={tCommon('back')}
            >
              <ArrowLeft className="rtl:rotate-180" />
            </Button>
          )}
          <IssueBreadcrumb
            projectKey={project.project.ref}
            projectName={project.project.name}
            showProject={showProject}
            identifier={issue?.identifier ?? null}
            issueId={issueId}
            ancestors={issue?.ancestors ?? []}
            compact
          />
        </div>
        <div className="flex items-center gap-1">
          {issue && (
            <>
              <IssueActionsBar
                project={project}
                issue={issue}
                variant="header"
                onDeleted={onClose}
              />
              <div className="mx-1 h-5 w-px bg-border" />
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            onClick={() => onExpand(issue?.sequenceNumber ?? null)}
            title={t('openAsPage')}
          >
            <Maximize2 />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={onClose}
            title={tCommon('close')}
          >
            <X />
          </Button>
        </div>
      </div>

      <IssueDetailContent
        project={project}
        issueId={issueId}
        onIssueLoaded={setIssue}
        onDeleted={onClose}
      />
    </div>
  );
}
