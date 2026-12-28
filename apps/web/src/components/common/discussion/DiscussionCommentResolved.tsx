'use client';

import { CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { Button } from '@/components/ui/button';
import { useRelativeTime } from '@/context/relativeTimeContext';

// Who resolved a page's thread and when, as the page's comments show it, with Reopen for those
// who may comment.
export default function DiscussionCommentResolved({
  resolved,
  busy,
  onReopen,
}: {
  resolved: NonNullable<DiscussionMessage['resolved']>;
  busy: boolean;
  onReopen?: () => void;
}) {
  const t = useTranslations('documents.comments');
  const relativeTime = useRelativeTime();
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <CircleCheck className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">
        {resolved.byName
          ? t('resolvedBy', { name: resolved.byName, time: relativeTime(resolved.at) })
          : t('resolvedAt', { time: relativeTime(resolved.at) })}
      </span>
      {onReopen && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-my-1 h-6 px-2 text-xs text-muted-foreground"
          disabled={busy}
          onClick={onReopen}
        >
          {t('reopen')}
        </Button>
      )}
    </div>
  );
}
