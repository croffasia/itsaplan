'use client';

import { Check, Pencil, Reply, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import CommentReactionPicker from '@/components/common/comments/CommentReactionPicker';

const ACTION = 'h-6 px-2 text-xs text-muted-foreground';

// The actions on a message, shown on hover: react, edit and delete one's own, resolve the
// page's thread it starts, reply.
export default function DiscussionCommentActions({
  reacted,
  onReact,
  onEdit,
  onDelete,
  onResolve,
  onReply,
}: {
  reacted: string[];
  onReact?: (emoji: string) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onResolve?: () => void;
  onReply?: () => void;
}) {
  const t = useTranslations('discussions.actions');
  const tComments = useTranslations('documents.comments');
  if (!onReact && !onEdit && !onDelete && !onResolve && !onReply) return null;

  return (
    <div className="ms-auto flex shrink-0 items-center gap-0.5 focus-within:opacity-100 has-data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover/message:opacity-100">
      {onReact && (
        <CommentReactionPicker selected={reacted} onPick={onReact} className="max-sm:hidden" />
      )}
      {onEdit && (
        <Button size="sm" variant="ghost" onClick={onEdit} className={ACTION} title={t('edit')}>
          <Pencil className="size-3.5" />
        </Button>
      )}
      {onDelete && (
        <Button
          size="sm"
          variant="ghost"
          onClick={onDelete}
          className={`${ACTION} hover:text-destructive`}
          title={t('delete')}
        >
          <Trash className="size-3.5" />
        </Button>
      )}
      {onResolve && (
        <Button
          size="sm"
          variant="ghost"
          onClick={onResolve}
          className={ACTION}
          title={tComments('resolve')}
        >
          <Check className="size-3.5" />
        </Button>
      )}
      {onReply && (
        <Button size="sm" variant="ghost" onClick={onReply} className={ACTION}>
          <Reply className="size-3.5" />
          {t('reply')}
        </Button>
      )}
    </div>
  );
}
