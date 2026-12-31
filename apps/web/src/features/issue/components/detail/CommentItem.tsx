import { useEffect, useState } from 'react';
import { Link2, Pencil, Reply, Trash } from 'lucide-react';
import { toast } from 'sonner';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import GitHostMark from '@/components/common/git/GitHostMark';
import Avatar from '@/components/common/Avatar';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import RelativeTime from '@/components/common/RelativeTime';
import { readCommentDraft } from '@/utils/commentDrafts';
import { usePermissions } from '@/hooks/usePermissions';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { commentPath } from '@/utils/paths';
import CommentBody from './CommentBody';
import CommentComposer, { type ComposerContext } from './CommentComposer';
import CommentReactionPicker from '@/components/common/comments/CommentReactionPicker';
import CommentReactions from '@/components/common/comments/CommentReactions';
import { useCommentLink } from '../../context/commentLink';
import { useCommentReactions } from '../../hooks/useCommentReactions';
import { useDeleteComment } from '../../services/comments.service';
import { reactedEmojis, type ReactionViewer } from '@/utils/reactions';
import { writeClipboardText } from '../../utils/clipboard';
import { GIT_PROVIDER_CONFIG } from '@/utils/gitProviderConfig';
import { useTranslations } from 'next-intl';

// One comment inside a thread: a line of author, age and its actions over the
// rendered markdown body. A feed entry stores the author's name, not their picture,
// so the uploaded avatar comes in as a prop (null falls back to the initials circle).
// The indent of a reply belongs to CommentThread.

export default function CommentItem({
  item,
  image,
  onReply,
  canEdit,
  canDelete,
  viewer,
  composer,
}: {
  item: FeedItem;
  image: string | null;
  // Left out where the reader may not reply, as in the shared read-only feed and the
  // timeline popover.
  onReply?: () => void;
  // Set by CommentThread only where the current user may change this comment: its author or
  // a project owner, who may write one of this kind. The API asserts the same.
  canEdit?: boolean;
  canDelete?: boolean;
  // Set by CommentThread where the current user may react: whoever may write a comment of
  // this kind, on anyone's comment.
  viewer?: ReactionViewer;
  // The feed's composer state; the edit box posts with the same @-mention menu.
  composer?: ComposerContext;
}) {
  const t = useTranslations('issue.comments');
  const tMenu = useTranslations('issue.menu');
  const deleteComment = useDeleteComment();
  const link = useCommentLink();
  const ws = useWorkspaceSlug();
  const { can } = usePermissions();
  const author = item.actorName ?? t('unknownAuthor');
  const [editing, setEditing] = useState<'clicked' | 'restored' | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { reactions, toggle } = useCommentReactions(item, viewer);
  const userId = composer?.userId;
  const issueId = composer?.issueId;

  useEffect(() => {
    if (
      canEdit &&
      userId &&
      issueId != null &&
      readCommentDraft(userId, issueId, `edit:${item.id}`) != null
    )
      setEditing('restored');
  }, [canEdit, userId, issueId, item.id]);

  async function copyLink(projectKey: string, sequenceNumber: number) {
    try {
      await writeClipboardText(
        `${window.location.origin}${commentPath(ws, projectKey, sequenceNumber, item.id)}`,
      );
      toast.success(t('linkCopied'));
    } catch {
      toast.error(tMenu('copyFailed'));
    }
  }

  return (
    // The id is the scroll target of the last-comment bubble and of a comment link.
    <div id={`feed-item-${item.id}`} className="group/comment relative scroll-mt-20">
      {link?.highlightedId === item.id && (
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-x-2 -inset-y-1.5 animate-out rounded-lg bg-primary/10 delay-1000 duration-1000 fill-mode-forwards fade-out motion-reduce:animate-none"
        />
      )}
      <div className="flex items-center gap-2.5">
        <Avatar name={author} image={image} className="size-6 shrink-0 text-[10px]" />
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate text-[13px] font-semibold">{author}</span>
          {item.actorSource && <ActorSourceIcon source={item.actorSource} />}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          · <RelativeTime value={item.createdAt} />
          {item.editedAt && ` · ${t('edited')}`}
        </span>
        {(onReply || canEdit || canDelete || toggle || link || item.repositoryComment) && (
          <div className="ms-auto flex shrink-0 items-center gap-0.5 focus-within:opacity-100 has-data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover/comment:opacity-100">
            {toggle && viewer && (
              <CommentReactionPicker
                selected={reactedEmojis(reactions, viewer.id)}
                onPick={toggle}
                className="max-sm:hidden"
              />
            )}
            {item.repositoryComment && (
              <Button
                asChild
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-xs text-muted-foreground"
              >
                <a
                  href={item.repositoryComment.url}
                  target="_blank"
                  rel="noreferrer"
                  title={t('openOnHost', {
                    provider: GIT_PROVIDER_CONFIG[item.repositoryComment.provider].label,
                  })}
                >
                  <GitHostMark host={item.repositoryComment.provider} className="size-3.5" />
                </a>
              </Button>
            )}
            {link && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void copyLink(link.projectKey, link.sequenceNumber)}
                className="h-6 px-2 text-xs text-muted-foreground"
                title={t('copyLink')}
              >
                <Link2 className="size-3.5" />
              </Button>
            )}
            {canEdit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing('clicked')}
                className="h-6 px-2 text-xs text-muted-foreground"
                title={t('edit')}
              >
                <Pencil className="size-3.5" />
              </Button>
            )}
            {canDelete && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirmingDelete(true)}
                className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
                title={t('deleteComment')}
              >
                <Trash className="size-3.5" />
              </Button>
            )}
            {onReply && (
              <Button
                size="sm"
                variant="ghost"
                onClick={onReply}
                className="h-6 px-2 text-xs text-muted-foreground"
              >
                <Reply className="size-3.5" />
                {t('reply')}
              </Button>
            )}
          </div>
        )}
      </div>
      {editing && composer ? (
        <div className="mt-1 ps-8.5">
          <CommentComposer
            {...composer}
            commentId={item.id}
            initialBody={item.body ?? ''}
            onInternal={item.internal}
            restored={editing === 'restored'}
            onClose={() => setEditing(null)}
          />
        </div>
      ) : (
        <CommentBody
          issueId={item.issueId}
          body={item.body ?? ''}
          internal={item.internal}
          canEditImages={!!canEdit && can('attachments', 'edit')}
        />
      )}
      <CommentReactions
        className="ps-8.5"
        reactions={reactions}
        viewerId={viewer?.id}
        onToggle={toggle}
      />

      {confirmingDelete && (
        <ConfirmDialog
          title={t('deleteComment')}
          confirmLabel={t('deleteComment')}
          onConfirm={async () => {
            await deleteComment.mutateAsync({ issueId: item.issueId, commentId: item.id });
            setConfirmingDelete(false);
          }}
          onClose={() => setConfirmingDelete(false)}
        >
          <p className="text-sm text-muted-foreground">
            {t(
              composer?.repositoryIssue
                ? 'deleteSyncedCommentConfirmation'
                : 'deleteCommentConfirmation',
            )}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
