import type { InternalDraft } from '../../hooks/useInternalDrafts';
import { useTranslations } from 'next-intl';
import { LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  type InternalCommentScope,
  useChangeInternalComment,
} from '../../services/internalComments.service';

export default function InternalCommentEditor({
  scope,
  commentId,
  draft,
}: {
  scope: InternalCommentScope;
  commentId?: number;
  draft: InternalDraft;
}) {
  const t = useTranslations('issue.internalComments');
  const common = useTranslations('common');
  const body = draft.body ?? '';
  const save = useChangeInternalComment(scope, commentId);

  function submit() {
    if (save.isPending || !body.trim()) return;
    save
      .mutateAsync(body.trim())
      .then(draft.clear)
      .catch(() => {}); // The mutation cache reports the failure.
  }

  return (
    <div className="space-y-2">
      <Textarea
        dir="auto"
        autoComplete="off"
        aria-label={t('title')}
        placeholder={t('placeholder')}
        className="bg-background"
        value={body}
        maxLength={10000}
        onChange={(event) => draft.change(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            (event.ctrlKey || event.metaKey) &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex justify-end gap-2">
        {commentId !== undefined && (
          <Button size="sm" variant="ghost" onClick={draft.clear}>
            {common('cancel')}
          </Button>
        )}
        <Button size="sm" disabled={!body.trim() || save.isPending} onClick={submit}>
          <LockKeyhole />
          {commentId !== undefined ? common('save') : t('post')}
        </Button>
      </div>
    </div>
  );
}
