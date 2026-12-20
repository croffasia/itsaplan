'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Discussion, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { cn } from '@/lib/utils';
import { MessageScrollerProvider } from '@/components/ui/message-scroller';
import { reactedEmojis } from '@/utils/reactions';
import DocumentChangesDialog from '@/components/common/document-changes/DocumentChangesDialog';
import DiscussionComment from './DiscussionComment';
import DiscussionComposer from './DiscussionComposer';
import DiscussionEventRun from './DiscussionEventRun';
import DiscussionMessages from './DiscussionMessages';
import { discussionMentions } from './discussionMentions';
import { useDiscussionThread } from './useDiscussionThread';

// The chat of an issue, a Docs page or an initiative: its messages and events, and the box that
// writes a comment on it. `flush` leaves out the side padding, for a column that has its own.
export default function DiscussionThread({
  discussion,
  workspaceId,
  flush = false,
}: {
  discussion: Discussion;
  workspaceId: number;
  flush?: boolean;
}) {
  const t = useTranslations('discussions');
  const tDocuments = useTranslations('documents');
  const { query, messages, viewerId, send, edit, remove, react, resolve, uploadTo } =
    useDiscussionThread(discussion, workspaceId);
  const [replyTo, setReplyTo] = useState<DiscussionMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [changesOf, setChangesOf] = useState<DiscussionMessage | null>(null);

  const name = discussion.key ?? (discussion.title || tDocuments('untitled'));
  const mentions = discussionMentions(discussion, workspaceId, replyTo);

  // The same handlers for every message, so a message that did not change is not drawn again.
  const toggleReaction = react.mutate;
  const resolveThread = resolve.mutate;
  const removeMessage = remove.mutateAsync;
  const startEdit = (message: DiscussionMessage) => setEditingId(message.id);
  const reactTo = (message: DiscussionMessage, emoji: string) =>
    toggleReaction({
      message,
      emoji,
      add: !reactedEmojis(message.reactions, viewerId ?? undefined).includes(emoji),
    });
  const resolveOrReopen = (message: DiscussionMessage) =>
    resolveThread({ message, resolved: !message.resolved });

  const renderRow = (row: DiscussionMessage[]) => {
    const message = row[0];
    if (message.type === 'event')
      return (
        <DiscussionEventRun
          kind={discussion.kind}
          run={row}
          onShowChanges={discussion.kind === 'document' ? setChangesOf : undefined}
        />
      );
    const editing = editingId === message.id;
    return (
      <DiscussionComment
        message={message}
        viewerId={viewerId}
        canComment={discussion.canComment}
        editor={
          editing ? (
            <DiscussionComposer
              placeholder={t('composer.editPlaceholder')}
              mentions={discussionMentions(discussion, workspaceId, message)}
              initialBody={message.body ?? ''}
              onCancel={() => setEditingId(null)}
              uploadFile={uploadTo(message)}
              onSend={async (body) => {
                await edit.mutateAsync({ message, body });
                setEditingId(null);
              }}
            />
          ) : null
        }
        resolving={resolve.isPending && resolve.variables?.message.id === message.id}
        onReply={setReplyTo}
        onEdit={startEdit}
        onDelete={removeMessage}
        onReact={reactTo}
        onResolve={resolveOrReopen}
      />
    );
  };

  return (
    // A discussion keeps to its newest message while the reader is at the end of it.
    <MessageScrollerProvider autoScroll>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-hidden">
          {!query.isLoading && (
            <DiscussionMessages
              messages={messages}
              viewerId={viewerId}
              hasEarlier={query.hasNextPage}
              loadingEarlier={query.isFetchingNextPage}
              onLoadEarlier={() => void query.fetchNextPage()}
              renderRow={renderRow}
              flush={flush}
            />
          )}
        </div>
        <div
          className={cn(
            'mx-auto w-full max-w-3xl shrink-0 pt-2',
            flush ? 'pb-0' : 'px-4 pb-4 sm:px-6',
          )}
        >
          {discussion.canComment ? (
            <DiscussionComposer
              placeholder={t('composer.placeholder', { name })}
              mentions={mentions}
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              uploadFile={uploadTo(replyTo)}
              onSend={async (body) => {
                await send.mutateAsync({ body, replyTo });
                setReplyTo(null);
              }}
            />
          ) : (
            <p className="text-center text-sm text-muted-foreground">{t('composer.readOnly')}</p>
          )}
        </div>
      </div>
      {changesOf?.edit && (
        <DocumentChangesDialog
          open
          documentId={discussion.id}
          title={discussion.title}
          from={changesOf.edit.from}
          to={changesOf.edit.to}
          onOpenChange={() => setChangesOf(null)}
        />
      )}
    </MessageScrollerProvider>
  );
}
