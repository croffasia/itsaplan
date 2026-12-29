import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Trash } from 'lucide-react';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import RelativeTime from '@/components/common/RelativeTime';
import type { InternalComment } from '@/lib/api/endpoints/internalComments';
import {
  type InternalCommentScope,
  useChangeInternalComment,
} from '../../services/internalComments.service';
import type { InternalDraft } from '../../hooks/useInternalDrafts';
import InternalCommentEditor from './InternalCommentEditor';

export default function InternalCommentItem({
  scope,
  comment,
  canEdit,
  draft,
}: {
  scope: InternalCommentScope;
  comment: InternalComment;
  canEdit: boolean;
  draft: InternalDraft;
}) {
  const t = useTranslations('issue.comments');
  const [confirm, setConfirm] = useState(false);
  const remove = useChangeInternalComment(scope, comment.id);

  return (
    <article className="space-y-1 border-t pt-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span dir="auto" className="truncate font-medium text-foreground">
          {comment.authorName ?? t('unknownAuthor')}
        </span>
        <RelativeTime value={comment.createdAt} />
        {comment.updatedAt && t('edited')}
        {canEdit && draft.body === undefined && (
          <div className="ms-auto flex">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t('edit')}
              onClick={() => draft.change(comment.body)}
            >
              <Pencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t('deleteComment')}
              onClick={() => setConfirm(true)}
            >
              <Trash />
            </Button>
          </div>
        )}
      </div>
      {draft.body !== undefined && canEdit ? (
        <InternalCommentEditor scope={scope} commentId={comment.id} draft={draft} />
      ) : (
        <p dir="auto" className="text-sm wrap-anywhere whitespace-pre-wrap">
          {comment.body}
        </p>
      )}
      {confirm && canEdit && (
        <ConfirmDialog
          title={t('deleteComment')}
          confirmLabel={t('deleteComment')}
          onConfirm={() => remove.mutateAsync(null)}
          onClose={() => setConfirm(false)}
        />
      )}
    </article>
  );
}
