'use client';

import { memo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import type { DiscussionMessage } from '@/lib/api/endpoints/discussions';
import ApprovalCardList from '@/components/common/agent-approvals/ApprovalCardList';
import CommentReactions from '@/components/common/comments/CommentReactions';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { reactedEmojis } from '@/utils/reactions';
import DiscussionCommentActions from './DiscussionCommentActions';
import DiscussionCommentAuthor from './DiscussionCommentAuthor';
import DiscussionCommentBody from './DiscussionCommentBody';
import DiscussionCommentQuote from './DiscussionCommentQuote';
import DiscussionCommentReplyTo from './DiscussionCommentReplyTo';
import DiscussionCommentResolved from './DiscussionCommentResolved';

// One message, drawn like a comment in an issue's activity. The handlers take the message, so a
// list passes the same ones to every message and draws again only the messages that changed. A
// message that starts a page's thread on selected text resolves or reopens it.
const DiscussionComment = memo(function DiscussionComment({
  message,
  approvals,
  viewerId,
  canReact,
  canReply,
  editor,
  resolving,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onResolve,
}: {
  message: DiscussionMessage;
  approvals?: AgentApproval[];
  viewerId: string | null;
  canReact: boolean;
  canReply: boolean;
  // The edit box, while the message is being edited.
  editor: ReactNode;
  resolving: boolean;
  onReply: (message: DiscussionMessage) => void;
  onEdit: (message: DiscussionMessage) => void;
  onDelete: (message: DiscussionMessage) => Promise<void>;
  onReact: (message: DiscussionMessage, emoji: string) => void;
  onResolve: (message: DiscussionMessage) => void;
}) {
  const t = useTranslations('discussions.actions');
  const [confirming, setConfirming] = useState(false);
  const mine = viewerId != null && message.author.id === viewerId;
  const react = canReact ? (emoji: string) => onReact(message, emoji) : undefined;
  const resolve = canReact && message.quote ? () => onResolve(message) : undefined;

  return (
    <div className="group/message flex flex-col gap-1.5 py-3">
      <div className="flex min-h-6 items-center gap-2.5">
        <DiscussionCommentAuthor
          author={message.author}
          issue={message.issue}
          createdAt={message.createdAt}
          editedAt={message.editedAt}
        />
        <DiscussionCommentActions
          reacted={reactedEmojis(message.reactions, viewerId ?? undefined)}
          onReact={react}
          onEdit={mine && !editor ? () => onEdit(message) : undefined}
          onDelete={mine ? () => setConfirming(true) : undefined}
          onResolve={message.resolved || resolving ? undefined : resolve}
          onReply={canReply ? () => onReply(message) : undefined}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-2 ps-8.5">
        {message.replyTo && <DiscussionCommentReplyTo replyTo={message.replyTo} />}
        {message.quote && <DiscussionCommentQuote quote={message.quote} />}
        {message.resolved && (
          <DiscussionCommentResolved
            resolved={message.resolved}
            busy={resolving}
            onReopen={resolve}
          />
        )}
        {editor ?? <DiscussionCommentBody body={message.body} />}
        <ApprovalCardList approvals={approvals} />
        <CommentReactions
          reactions={message.reactions}
          viewerId={viewerId ?? undefined}
          onToggle={react}
        />
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('deleteTitle')}
          confirmLabel={t('delete')}
          onConfirm={() => onDelete(message)}
          onClose={() => setConfirming(false)}
        >
          <p className="text-sm text-muted-foreground">{t('deleteText')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
});

export default DiscussionComment;
