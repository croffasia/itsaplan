'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { DocumentComment } from '@/lib/api/endpoints/documents';
import Avatar from '@/components/common/Avatar';
import CommentReactions from '@/components/common/comments/CommentReactions';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import RelativeTime from '@/components/common/RelativeTime';
import { reactedEmojis } from '@/utils/reactions';
import DocumentCommentInput from './DocumentCommentInput';
import DocumentCommentMessageActions from './DocumentCommentMessageActions';

// One message of a thread, with its reactions. Its author edits it in place; its author or
// whoever runs the space's Docs deletes it, and the first message takes the thread with it.
export default function DocumentCommentMessage({
  spaceKey,
  comment,
  image,
  userId,
  canEdit,
  canReact,
  canDelete,
  busy,
  onSave,
  onDelete,
  onReact,
}: {
  spaceKey: string;
  comment: DocumentComment;
  image: string | null;
  userId: string | null;
  canEdit: boolean;
  canReact: boolean;
  canDelete: boolean;
  busy: boolean;
  onSave: (body: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onReact: (emoji: string, add: boolean) => void;
}) {
  const t = useTranslations('documents.comments');
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const name = comment.authorName ?? t('unknownAuthor');
  const reacted = reactedEmojis(comment.reactions, userId ?? undefined);
  const react = canReact ? (emoji: string) => onReact(emoji, !reacted.includes(emoji)) : undefined;

  return (
    <div className="group/msg flex gap-3">
      <Avatar name={name} image={image} className="size-7" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
          <span className="truncate text-[13px] font-semibold text-foreground" dir="auto">
            {name}
          </span>
          <RelativeTime value={comment.createdAt} className="shrink-0" />
          {draft === null && (
            <DocumentCommentMessageActions
              reacted={reacted}
              onReact={react}
              onEdit={canEdit ? () => setDraft(comment.body) : undefined}
              onDelete={canDelete ? () => setConfirming(true) : undefined}
            />
          )}
        </div>
        {draft !== null ? (
          <form
            className="mt-1 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy || !draft.trim()) return;
              void onSave(draft)
                .then(() => setDraft((current) => (current === draft ? null : current)))
                .catch(() => undefined);
            }}
          >
            <DocumentCommentInput
              spaceKey={spaceKey}
              documentId={comment.documentId}
              autoFocus
              rows={2}
              aria-label={t('edit')}
              className="min-h-0 bg-background [box-shadow:inset_0_0_0_1px_var(--input)]"
              value={draft}
              onValueChange={setDraft}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="flex justify-end gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => setDraft(null)}
              >
                {t('cancel')}
              </Button>
              <Button size="sm" className="h-7" disabled={busy || !draft.trim()}>
                {t('save')}
              </Button>
            </div>
          </form>
        ) : (
          <MarkdownEditor
            key={comment.body}
            className="mt-1 text-sm leading-[1.6] break-words"
            defaultValue={comment.body}
            editable={false}
          />
        )}
        <CommentReactions
          reactions={comment.reactions}
          viewerId={userId ?? undefined}
          onToggle={react}
        />
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('delete')}
          confirmLabel={t('delete')}
          onConfirm={onDelete}
          onClose={() => setConfirming(false)}
        >
          <p className="text-sm text-muted-foreground">
            {comment.parentId ? t('deleteText') : t('deleteThreadText')}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
