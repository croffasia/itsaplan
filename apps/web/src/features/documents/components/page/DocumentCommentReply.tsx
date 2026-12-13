'use client';

import { CornerDownLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import DocumentCommentInput from './DocumentCommentInput';

// A one-line comment box: a reply under a thread, or a new thread on the whole page. Enter
// sends, Shift+Enter starts a new line. Its owner keeps the text, so a reply stays while
// another thread is in view.
export default function DocumentCommentReply({
  projectKey,
  documentId,
  value,
  placeholder,
  autoFocus,
  busy,
  className,
  onValueChange,
  onReply,
}: {
  projectKey: string;
  documentId: number;
  value: string;
  placeholder: string;
  autoFocus?: boolean;
  busy: boolean;
  className?: string;
  onValueChange: (value: string) => void;
  onReply: (body: string) => Promise<void>;
}) {
  const t = useTranslations('documents.comments');
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (!value.trim()) return;
        void onReply(value)
          .then(() => onValueChange(''))
          .catch(() => undefined);
      }}
    >
      <div className="relative">
        <DocumentCommentInput
          projectKey={projectKey}
          documentId={documentId}
          rows={1}
          autoFocus={autoFocus}
          aria-label={placeholder}
          placeholder={placeholder}
          className="min-h-9 py-2 pe-9 text-[13px] md:text-[13px]"
          readOnly={busy}
          value={value}
          onValueChange={onValueChange}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <Button
          type="submit"
          variant="ghost"
          size="icon-xs"
          disabled={busy}
          aria-label={t('send')}
          title={t('send')}
          className="absolute end-1 bottom-1 text-muted-foreground"
        >
          <CornerDownLeft className="rtl:-scale-x-100" />
        </Button>
      </div>
    </form>
  );
}
