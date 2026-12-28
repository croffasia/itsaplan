'use client';

import { useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useIsMac } from '@/context/useHotkeys';
import DocumentCommentInput from './DocumentCommentInput';
import DocumentCommentQuote from './DocumentCommentQuote';

// The first message of a new thread on the selected text. Escape drops it.
export default function DocumentCommentDraft({
  spaceKey,
  documentId,
  quote,
  failed,
  busy,
  onSubmit,
  onCancel,
}: {
  spaceKey: string;
  documentId: number;
  quote: string;
  failed: boolean;
  busy: boolean;
  onSubmit: (body: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('documents.comments');
  const isMac = useIsMac();
  const [body, setBody] = useState('');

  return (
    <form
      className="m-3 flex flex-col gap-3 rounded-xl bg-card p-3 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && body.trim()) onSubmit(body);
      }}
    >
      <DocumentCommentQuote quote={quote} />
      <DocumentCommentInput
        spaceKey={spaceKey}
        documentId={documentId}
        autoFocus
        rows={2}
        aria-label={t('add')}
        placeholder={t('placeholder')}
        readOnly={busy}
        value={body}
        onValueChange={setBody}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      {failed && (
        <p
          role="alert"
          className="flex items-start gap-2 text-[13px] leading-[1.45] text-destructive"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>{t('failed')}</span>
        </p>
      )}
      <div className="flex items-center gap-3">
        <span className="me-auto text-xs text-muted-foreground">
          {/* The left-to-right mark keeps ⌘ before Enter in Arabic and Persian. */}
          {t('composerHint', { key: isMac ? '\u200e⌘' : 'Ctrl' })}
        </span>
        <Button size="sm" className="h-7" disabled={busy || !body.trim()}>
          {failed ? t('retry') : t('add')}
        </Button>
      </div>
    </form>
  );
}
