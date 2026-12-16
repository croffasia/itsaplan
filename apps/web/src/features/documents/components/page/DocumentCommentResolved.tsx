'use client';

import { CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DocumentComment } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { useRelativeTime } from '@/context/relativeTimeContext';

// Who resolved a thread and when, with Reopen for those who may comment.
export default function DocumentCommentResolved({
  comment,
  canComment,
  busy,
  onReopen,
}: {
  comment: DocumentComment;
  canComment: boolean;
  busy: boolean;
  onReopen: () => void;
}) {
  const t = useTranslations('documents.comments');
  const relativeTime = useRelativeTime();
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <CircleCheck className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">
        {comment.resolvedByName
          ? t('resolvedBy', {
              name: comment.resolvedByName,
              time: relativeTime(comment.resolvedAt!),
            })
          : t('resolvedAt', { time: relativeTime(comment.resolvedAt!) })}
      </span>
      {canComment && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-my-1 ms-auto h-7 text-muted-foreground"
          disabled={busy}
          onClick={onReopen}
        >
          {t('reopen')}
        </Button>
      )}
    </div>
  );
}
