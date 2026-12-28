import type { KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import { useIssueQuery } from '@/services/issues.service';
import { isTypingTarget } from '@/utils/hotkeys';
import { useIssueTitle } from '../../hooks/useIssueTitle';
import IssueDetailFrame, { type IssueDetailFrameProps } from './IssueDetailFrame';

// The issue detail as a centered dialog over the project, the whole screen on a phone.
export default function IssueDetailDialog(props: IssueDetailFrameProps) {
  const { issueId, onClose } = props;
  const t = useTranslations('workItems.share');
  const isMobile = useIsMobile();
  const issue = useIssueQuery(issueId).data;
  useIssueTitle(issueId, 'panel');

  // A press on the backdrop closes the dialog before the focused field blurs, and a field
  // saves on blur.
  const close = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };

  // As in the side panel, the first Escape in a text field only leaves the field. A popover's
  // Escape also bubbles here, through its React parent.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (e.key !== 'Escape' || e.nativeEvent.isComposing || !e.currentTarget.contains(target))
      return;
    if (!isTypingTarget(target)) {
      close();
      return;
    }
    target.blur();
    // The editor skips an Escape the dialog has already handled, so its "/" or "@" list would
    // stay open. The list closes on a press outside it.
    e.currentTarget.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  };

  return (
    <Modal
      title={issue ? `${issue.identifier} ${issue.title}` : t('issueTitle')}
      hideTitle
      hideClose
      flush
      wide="xl"
      fullscreen={isMobile}
      className={cn('outline-none', !isMobile && 'h-[85vh]')}
      onClose={close}
      // The first control is an icon button, whose tooltip would open with the dialog.
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).focus();
      }}
    >
      <div
        data-own-escape
        data-issue-detail
        className="flex min-h-0 flex-1 flex-col"
        onKeyDown={onKeyDown}
      >
        <IssueDetailFrame key={issueId} {...props} />
      </div>
    </Modal>
  );
}
