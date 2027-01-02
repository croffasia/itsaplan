'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { Button } from '@/components/ui/button';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerViewport,
  useMessageScroller,
} from '@/components/ui/message-scroller';
import InternalCommentBlock from '@/components/common/comments/InternalCommentBlock';
import InitialScrollToEnd from '@/components/common/agent-chat/InitialScrollToEnd';
import { cn } from '@/lib/utils';
import { dayKey, formatLongDate } from '@/utils/dates';

// Events of the same kind by the same person in a row reach `renderRow` together, a comment
// alone. Internal comments in a row share one panel. A message the viewer sends brings the list
// to the end, wherever it was read. `flush` leaves out the side padding, for a column that has
// its own.
export default function DiscussionMessages({
  messages,
  viewerId,
  hasEarlier,
  loadingEarlier,
  onLoadEarlier,
  renderRow,
  children,
  flush = false,
}: {
  messages: DiscussionMessage[];
  viewerId: string | null;
  hasEarlier: boolean;
  loadingEarlier: boolean;
  onLoadEarlier: () => void;
  renderRow: (row: DiscussionMessage[]) => ReactNode;
  // Under the newest message.
  children?: ReactNode;
  flush?: boolean;
}) {
  const t = useTranslations('discussions');
  const { scrollToEnd } = useMessageScroller();
  const newest = messages.at(-1);
  const sent = newest?.type === 'comment' && newest.author.id === viewerId ? newest.id : null;
  const shown = useRef(sent);
  useEffect(() => {
    if (sent && sent !== shown.current) scrollToEnd({ behavior: 'smooth' });
    shown.current = sent;
  }, [sent, scrollToEnd]);

  const rows = rowsOf(messages);

  return (
    <MessageScroller>
      <InitialScrollToEnd hasMessages={messages.length > 0} />
      <MessageScrollerViewport aria-label={t('messages')}>
        <MessageScrollerContent
          className={cn('mx-auto w-full max-w-3xl gap-0 py-4', !flush && 'px-4 sm:px-6')}
        >
          {hasEarlier && (
            <Button
              variant="ghost"
              size="sm"
              className="self-center text-muted-foreground"
              disabled={loadingEarlier}
              onClick={onLoadEarlier}
            >
              {t('earlier')}
            </Button>
          )}
          {messages.length === 0 && (
            <p className="m-auto text-sm text-muted-foreground">{t('noMessages')}</p>
          )}
          {rows.map(({ row, newDay }, i) => (
            <MessageScrollerItem key={row[0].id} messageId={row[0].id} className="flex flex-col">
              {newDay && (
                <p className="ps-8.5 pt-6 pb-2 text-xs font-medium text-subtle-foreground">
                  {formatLongDate(row[0].createdAt)}
                </p>
              )}
              <div className="relative flex flex-col before:absolute before:inset-y-0 before:start-3 before:w-px before:bg-border">
                {isInternal(rows[i]) ? (
                  <InternalCommentBlock
                    starts={newDay || !isInternal(rows[i - 1])}
                    ends={rows[i + 1]?.newDay || !isInternal(rows[i + 1])}
                  >
                    {renderRow(row)}
                  </InternalCommentBlock>
                ) : (
                  renderRow(row)
                )}
              </div>
            </MessageScrollerItem>
          ))}
          {children}
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <MessageScrollerButton />
    </MessageScroller>
  );
}

interface Row {
  row: DiscussionMessage[];
  newDay: boolean;
}

const isInternal = (row?: Row) => !!row?.row[0].internal;

function rowsOf(messages: DiscussionMessage[]) {
  const rows: Row[] = [];
  let previous: DiscussionMessage | undefined;
  for (const message of messages) {
    const newDay = !previous || dayKey(previous.createdAt) !== dayKey(message.createdAt);
    const last = rows.at(-1)?.row;
    if (!newDay && last && previous && sameChange(previous, message)) last.push(message);
    else rows.push({ row: [message], newDay });
    previous = message;
  }
  return rows;
}

function sameChange(a: DiscussionMessage, b: DiscussionMessage): boolean {
  return (
    a.type === 'event' &&
    b.type === 'event' &&
    a.action === b.action &&
    a.author.id === b.author.id &&
    a.author.name === b.author.name &&
    a.issue?.id === b.issue?.id
  );
}
