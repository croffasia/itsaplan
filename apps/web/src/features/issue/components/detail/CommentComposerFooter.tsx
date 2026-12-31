import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import IssueAttachButton from '../shared/IssueAttachButton';
import { useTranslations } from 'next-intl';

// The bar under a comment box: the file picker, who sees the comment and the send hint, then
// cancel and the submit button.
export default function CommentComposerFooter({
  hidden,
  showHint,
  onAttach,
  visibility,
  onCancel,
  submitLabel,
  canSubmit,
  onSubmit,
}: {
  hidden: boolean;
  showHint: boolean;
  // Left out for a person who may not add files.
  onAttach?: (files: FileList | null) => void;
  visibility: ReactNode;
  onCancel?: () => void;
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => void;
}) {
  const t = useTranslations('issue.comments');
  const cmdKey = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-2 border-t px-2.5 py-2',
        hidden && 'hidden',
      )}
    >
      <div className="flex items-center gap-1.5">
        {onAttach && <IssueAttachButton size="icon-sm" onPick={onAttach} />}
        {visibility}
        {showHint && (
          <span className="text-[11px] text-subtle-foreground">
            <kbd
              dir="ltr"
              className="rounded bg-muted px-1.5 py-0.5 font-sans text-[10px] font-medium"
            >
              {cmdKey} ↵
            </kbd>
            <span className="ms-1.5">{t('toSend')}</span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t('cancel')}
          </Button>
        )}
        <Button size="sm" disabled={!canSubmit} onClick={onSubmit}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
