import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { DialogTitle } from '@/components/ui/dialog';

// The header of the new issue dialog on a phone: close, where the issue goes, and create, which
// stays in reach above the keyboard.
export default function NewIssuePhoneBar({
  heading,
  place,
  canSubmit,
  onSubmit,
  onClose,
}: {
  // Shown instead of the place, for an issue created from another one.
  heading?: string;
  place: ReactNode;
  canSubmit: boolean;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('issue.create');
  const tCommon = useTranslations('common');
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b ps-1 pe-3">
      <Button
        variant="ghost"
        className="size-11 text-muted-foreground hover:text-foreground"
        aria-label={tCommon('close')}
        onClick={onClose}
      >
        <X />
      </Button>
      <div className="flex min-w-0 flex-1 justify-center px-2 text-sm text-muted-foreground">
        {heading ? (
          <DialogTitle className="truncate text-sm leading-5 text-foreground">
            {heading}
          </DialogTitle>
        ) : (
          <>
            <DialogTitle className="sr-only">{t('title')}</DialogTitle>
            {place}
          </>
        )}
      </div>
      <Button size="sm" disabled={!canSubmit} onClick={onSubmit}>
        {t('submitShort')}
      </Button>
    </header>
  );
}
