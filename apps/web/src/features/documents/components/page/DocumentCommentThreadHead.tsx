'use client';

import { Check, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DocumentComment } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import DocumentCommentQuote from './DocumentCommentQuote';

// The quoted text of a thread, which shows it in the page, or a label on a thread about the
// whole page, and Resolve: spelled out on the active thread, an icon on hover on the others.
export default function DocumentCommentThreadHead({
  comment,
  active,
  canResolve,
  busy,
  onActivate,
  onResolve,
}: {
  comment: DocumentComment;
  active: boolean;
  canResolve: boolean;
  busy: boolean;
  onActivate: () => void;
  onResolve: () => void;
}) {
  const t = useTranslations('documents.comments');
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-2">
        {comment.from === null ? (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px] leading-5 text-muted-foreground">
            <FileText className="size-3.5 shrink-0" />
            {t('onPage')}
          </span>
        ) : (
          <button
            type="button"
            title={comment.orphaned ? t('textRemoved') : t('showInPage')}
            className="min-w-0 flex-1 text-start hover:*:text-foreground"
            onClick={onActivate}
          >
            <DocumentCommentQuote quote={comment.quote} orphaned={comment.orphaned} />
          </button>
        )}
        {canResolve && (
          <Button
            type="button"
            variant="ghost"
            size={active ? 'sm' : 'icon-sm'}
            className={cn(
              '-my-1 shrink-0 text-muted-foreground',
              !active &&
                'opacity-0 transition-opacity group-hover/thread:opacity-100 focus-visible:opacity-100 max-md:opacity-100',
            )}
            aria-label={active ? undefined : t('resolve')}
            title={t('resolve')}
            disabled={busy}
            onClick={onResolve}
          >
            <Check />
            {active && t('resolve')}
          </Button>
        )}
      </div>
      {comment.orphaned && (
        <p className="ms-3.5 text-xs text-muted-foreground italic">{t('textRemoved')}</p>
      )}
    </div>
  );
}
