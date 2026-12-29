import { useState } from 'react';
import { ChevronDown, LockKeyhole } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { InternalCommentScope } from '../../services/internalComments.service';
import { useInternalDrafts } from '../../hooks/useInternalDrafts';
import InternalCommentList from './InternalCommentList';

export default function InternalComments({
  scope,
  canWrite,
}: {
  scope: InternalCommentScope;
  canWrite: boolean;
}) {
  const t = useTranslations('issue.internalComments');
  const drafts = useInternalDrafts();
  const [open, setOpen] = useState(false);

  return (
    <section
      className="mb-6 rounded-lg border bg-muted/30"
      // Keep an image on the clipboard out of the issue's shared attachments.
      onPaste={(event) => event.stopPropagation()}
    >
      <Button
        variant="ghost"
        className="w-full justify-start gap-2 text-start whitespace-normal"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <LockKeyhole />
        {t('title')}
        <ChevronDown className={open ? 'ms-auto rotate-180' : 'ms-auto'} />
      </Button>
      {open && (
        <div className="space-y-3 px-3 pb-3">
          <p className="text-xs text-muted-foreground">{t('hint')}</p>
          <InternalCommentList scope={scope} canWrite={canWrite} drafts={drafts} />
        </div>
      )}
    </section>
  );
}
