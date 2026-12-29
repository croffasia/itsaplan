import { useRef, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import { useIssueQuery } from '@/services/issues.service';
import { isTypingTarget } from '@/utils/hotkeys';
import { useIssueTitle } from '../../hooks/useIssueTitle';
import { leaveField } from '../../utils/leaveField';
import IssueDetailFrame, { type IssueDetailFrameProps } from './IssueDetailFrame';

// The issue detail as a centered dialog over the project, the whole screen on a phone.
export default function IssueDetailDialog(props: IssueDetailFrameProps) {
  const { issueId, onClose } = props;
  const t = useTranslations('workItems.share');
  const isMobile = useIsMobile();
  const issue = useIssueQuery(issueId).data;
  const openerRef = useRef<Element | null>(null);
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
    if (isTypingTarget(target)) leaveField(target, e.nativeEvent);
    else close();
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
        openerRef.current = document.activeElement;
        e.preventDefault();
        (e.currentTarget as HTMLElement).focus();
      }}
      // Radix returns the focus to a dialog's trigger, and this dialog has none.
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        if (openerRef.current instanceof HTMLElement)
          openerRef.current.focus({ preventScroll: true });
      }}
      onPointerDownOutside={(e) => {
        if ((e.target as Element).closest('[data-sonner-toaster]')) e.preventDefault();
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
