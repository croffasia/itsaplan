import { type CSSProperties, useRef } from 'react';
import { Direction } from 'radix-ui';
import IssueDetailFrame, { type IssueDetailFrameProps } from './IssueDetailFrame';
import { useExitOnClickOutside } from '@/hooks/useExitOnClickOutside';
import { useExitOnEscape } from '@/hooks/useExitOnEscape';
import { useIssueTitle } from '../../hooks/useIssueTitle';
import ResizeGrip from '@/components/common/ResizeGrip';
import { useTranslations } from 'next-intl';

// The issue detail as a side panel over the project, at the end edge. Expand opens the
// same issue as a full page; the shared body lives in IssueDetailContent. The host sets
// IssuePanelOpenerCtx over it, so the issues it links to open in it too, and keeps the width
// the start edge drags.
export default function IssueDetail({
  width,
  onWidthChange,
  onWidthReset,
  ...frameProps
}: IssueDetailFrameProps & {
  width: number;
  onWidthChange: (width: number) => void;
  onWidthReset: () => void;
}) {
  const tCommon = useTranslations('common');
  const direction = Direction.useDirection();
  const panelRef = useRef<HTMLDivElement>(null);
  const { issueId, onClose } = frameProps;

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
        className="pointer-events-auto relative ms-auto h-full w-full shadow-[var(--side-panel-shadow)] sm:w-(--issue-panel-w) sm:max-w-[92vw]"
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
        <IssueDetailFrame {...frameProps} />
      </div>
    </div>
  );
}
