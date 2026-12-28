'use client';

import { Fragment, type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import type { DocumentComment } from '@/lib/api/endpoints/documents';
import ApprovalCardList from '@/components/common/agent-approvals/ApprovalCardList';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import DocumentCommentMessage from './DocumentCommentMessage';
import DocumentCommentReply from './DocumentCommentReply';
import DocumentCommentResolved from './DocumentCommentResolved';
import DocumentCommentThreadHead from './DocumentCommentThreadHead';

const linkClass = '-my-1 ms-8 h-7 self-start px-2 text-muted-foreground';

// One discussion: the quoted text, its messages, and a reply box or who resolved it.
// Only the active thread shows every message and its reply box. Another folds a long
// discussion to its first and last messages, and shows Reply unless a reply is typed into it.
export default function DocumentCommentThread({
  spaceKey,
  comment,
  replies,
  images,
  approvals,
  userId,
  manages,
  active,
  canComment,
  busy,
  onActivate,
  onHover,
  onResolve,
  onReopen,
  onReply,
  onEdit,
  onDelete,
  onReact,
}: {
  spaceKey: string;
  comment: DocumentComment;
  replies: DocumentComment[];
  images: Map<string, string | null>;
  // The requests of agents by the comment that tells of them.
  approvals: Map<string, AgentApproval[]>;
  userId: string | null;
  // Runs the space's Docs, so deletes the comments of others.
  manages: boolean;
  active: boolean;
  canComment: boolean;
  busy: boolean;
  onActivate: () => void;
  onHover: (hovered: boolean) => void;
  onResolve: () => void;
  onReopen: () => void;
  onReply: (body: string) => Promise<void>;
  onEdit: (id: string, body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReact: (id: string, emoji: string, add: boolean) => void;
}) {
  const t = useTranslations('documents.comments');
  const [expanded, setExpanded] = useState(false);
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);
  if (replying && !active) setReplying(false);
  const resolved = comment.resolvedAt !== null;
  const messages = [comment, ...replies];
  const hidden = active || expanded || messages.length < 4 ? 0 : messages.length - 2;
  const message = (item: DocumentComment) => {
    const own = item.authorId !== null && item.authorId === userId;
    return (
      <Fragment key={item.id}>
        <DocumentCommentMessage
          spaceKey={spaceKey}
          comment={item}
          image={item.authorId ? (images.get(item.authorId) ?? null) : null}
          userId={userId}
          canEdit={canComment && own}
          canReact={canComment}
          canDelete={canComment && (own || manages)}
          busy={busy}
          onSave={(body) => onEdit(item.id, body)}
          onDelete={() => onDelete(item.id)}
          onReact={(emoji, add) => onReact(item.id, emoji, add)}
        />
        <ApprovalCardList approvals={approvals.get(item.id)} />
      </Fragment>
    );
  };

  let footer: ReactNode = null;
  if (resolved) {
    footer = (
      <DocumentCommentResolved
        comment={comment}
        canComment={canComment}
        busy={busy}
        onReopen={onReopen}
      />
    );
  } else if (canComment && (active || reply)) {
    footer = (
      <DocumentCommentReply
        spaceKey={spaceKey}
        documentId={comment.documentId}
        value={reply}
        placeholder={t('replyPlaceholder')}
        autoFocus={replying}
        busy={busy}
        onValueChange={setReply}
        className="ms-10"
        onReply={onReply}
      />
    );
  } else if (canComment) {
    footer = (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={linkClass}
        onClick={() => {
          setReplying(true);
          onActivate();
        }}
      >
        {t('reply')}
      </Button>
    );
  }

  return (
    <article
      id={`document-comment-${comment.id}`}
      className={cn(
        'group/thread flex scroll-mt-2 flex-col gap-4 px-4 py-4 transition-colors',
        active ? 'bg-card' : 'hover:bg-muted/30',
      )}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <DocumentCommentThreadHead
        comment={comment}
        active={active}
        canResolve={!resolved && canComment}
        busy={busy}
        onActivate={onActivate}
        onResolve={onResolve}
      />
      {hidden > 0 ? (
        <>
          {message(messages[0])}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={linkClass}
            onClick={() => setExpanded(true)}
          >
            {t('moreReplies', { count: hidden })}
          </Button>
          {message(messages.at(-1)!)}
        </>
      ) : (
        messages.map(message)
      )}
      {footer}
    </article>
  );
}
