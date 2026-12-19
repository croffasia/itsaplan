import { type CSSProperties, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, X } from 'lucide-react';
import { Direction } from 'radix-ui';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueRelations } from '@/lib/api/endpoints/issues';
import IssueDetailContent from './IssueDetailContent';
import IssueBreadcrumb from '@/components/layout/IssueBreadcrumb';
import IssueActionsBar from '../actions/IssueActionsBar';
import { useExitOnClickOutside } from '@/hooks/useExitOnClickOutside';
import { useExitOnEscape } from '@/hooks/useExitOnEscape';
import { useIssueTitle } from '../../hooks/useIssueTitle';
import { Button } from '@/components/ui/button';
import ResizeGrip from '@/components/common/ResizeGrip';
import { useTranslations } from 'next-intl';

// The issue detail as a side panel over the project, at the end edge. Expand opens the
// same issue as a full page; the shared body lives in IssueDetailContent. The host sets
// IssuePanelOpenerCtx over it, so the issues it links to open in it too, and keeps the width
// the start edge drags. `onBack` returns to the issue the panel showed before, when the host
// has one.
export default function IssueDetail({
  project,
  showProject,
  issueId,
  onClose,
  onExpand,
  onBack,
  width,
  onWidthChange,
  onWidthReset,
}: {
  project: ProjectDetail;
  showProject: boolean;
  issueId: number;
  onClose: () => void;
  // Passed the issue's project-scoped number so the host can open the page URL
  // (/acme/ops/issue/MKT-42); null while the issue is still loading.
  onExpand: (sequenceNumber: number | null) => void;
  onBack: (() => void) | null;
  width: number;
  onWidthChange: (width: number) => void;
  onWidthReset: () => void;
}) {
  const t = useTranslations('issue');
  const tCommon = useTranslations('common');
  const direction = Direction.useDirection();
  const [issue, setIssue] = useState<IssueRelations | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useExitOnEscape(onClose);
  useExitOnClickOutside(panelRef, onClose);
  useIssueTitle(issueId, 'panel');

  return (
    <div
      // Above the floating chat button (z-40), which sits in the corner the panel's
      // last-comment bubble uses.
      className="pointer-events-none fixed inset-0 z-50 flex"
    >
      <div
        ref={panelRef}
        className="pointer-events-auto relative ms-auto h-full w-full sm:w-(--issue-panel-w) sm:max-w-[92vw]"
        style={{ '--issue-panel-w': `${width}px` } as CSSProperties}
      >
        {/* Outside the scrolling body, so it stays the panel's full height. The pointer
            moving away from the end edge the panel sits on widens it. */}
        <ResizeGrip
          label={tCommon('resizeIssuePanel')}
          className="absolute inset-y-0 start-0 z-20 max-sm:hidden"
          onDrag={(deltaX) => onWidthChange(width + (direction === 'rtl' ? deltaX : -deltaX))}
          onReset={onWidthReset}
        />
        {/* No padding at the top: the sticky header carries it, so it can sit flush
            against the panel edge with nothing showing above it. */}
        <div className="flex h-full flex-col overflow-y-auto bg-card px-5 pt-0 pb-5 shadow-[var(--side-panel-shadow)] sm:px-8">
          {/* The header stays at the top while the body scrolls under it. Negative
            margins cancel the panel padding so its translucent, blurred backdrop
            spans the full panel width. */}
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
      </div>
    </div>
  );
}
