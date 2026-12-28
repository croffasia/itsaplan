'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import CommentReactionPicker from '@/components/common/comments/CommentReactionPicker';
import { Button } from '@/components/ui/button';

const ACTION =
  'size-5.5 self-center text-muted-foreground opacity-0 transition-opacity group-hover/msg:opacity-100 focus-visible:opacity-100 max-md:opacity-100';

// The actions on one message of a thread, shown on hover: react, edit and delete.
export default function DocumentCommentMessageActions({
  reacted,
  onReact,
  onEdit,
  onDelete,
}: {
  reacted: string[];
  onReact?: (emoji: string) => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations('documents.comments');
  if (!onReact && !onEdit && !onDelete) return null;

  return (
    <span className="ms-auto flex items-center gap-0.5 has-data-[state=open]:[&>*]:opacity-100">
      {onReact && (
        <CommentReactionPicker
          selected={reacted}
          onPick={onReact}
          className={`${ACTION} px-0 max-sm:hidden`}
        />
      )}
      {onEdit && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={ACTION}
          aria-label={t('edit')}
          title={t('edit')}
          onClick={onEdit}
        >
          <Pencil />
        </Button>
      )}
      {onDelete && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={`${ACTION} hover:text-destructive`}
          aria-label={t('delete')}
          title={t('delete')}
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      )}
    </span>
  );
}
