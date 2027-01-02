import { useEffect, useRef, useState } from 'react';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { useSession } from '@/lib/auth-client';
import InternalCommentBlock from '@/components/common/comments/InternalCommentBlock';
import ApprovalCardList from '@/components/common/agent-approvals/ApprovalCardList';
import { usePermissions } from '@/hooks/usePermissions';
import { cn } from '@/lib/utils';
import { readCommentDraft } from '@/utils/commentDrafts';
import CommentItem from './CommentItem';
import CommentComposer, { type ComposerContext } from './CommentComposer';

// A comment and everything written under it: each reply a step further in than what
// it answers, and the reply box opens at the bottom. Internal replies in a row are on a panel of
// their own, which also holds the box that answers one of them.

// How deep a reply keeps stepping in. Past it the thread still nests, but on the same
// indent, so a long exchange does not squeeze the text off the screen.
const MAX_INDENT_DEPTH = 3;

// One row of the card: a comment and how far under the root it hangs.
interface Row {
  item: FeedItem;
  depth: number;
}

export default function CommentThread({
  root,
  startsBlock,
  endsBlock,
  repliesByParent,
  imageByUserId,
  composer,
  approvals,
}: {
  root: FeedItem;
  // Whether an internal thread is the first and the last one on the panel it shares with its
  // neighbours.
  startsBlock: boolean;
  endsBlock: boolean;
  repliesByParent: Map<number, FeedItem[]>;
  // Uploaded avatar per actor id (a feed entry stores the name, not the picture).
  imageByUserId: Map<string, string | null>;
  composer?: ComposerContext;
  // The requests of agents by the comment that tells of them.
  approvals: Map<string, AgentApproval[]>;
}) {
  // The row the open box answers, null while it is closed.
  const [replyTo, setReplyTo] = useState<(Row & { restored?: boolean }) | null>(null);
  const draftsChecked = useRef(false);

  // The same rules the API asserts: whoever may write a comment of this kind reacts to it, and
  // changes it as its author or a project owner.
  const { data: session } = useSession();
  const { can, isOwner } = usePermissions();
  const writesLike = (item: FeedItem) =>
    composer != null && can(item.internal ? 'internal_comments' : 'comments', 'create');
  const manages = (item: FeedItem) =>
    writesLike(item) && (isOwner || item.actorUserId === session?.user.id);
  // An internal comment takes only internal answers; one for everyone takes either kind.
  const answers = (item: FeedItem) =>
    writesLike(item) || (composer != null && !item.internal && can('internal_comments', 'create'));

  const viewer = session ? { id: session.user.id, name: session.user.name } : undefined;

  const rows = threadRows(root, repliesByParent);

  // An unsent reply reopens its box when the thread is shown again. Checked once, so a
  // box closed with Escape stays closed while the thread is on screen.
  useEffect(() => {
    if (draftsChecked.current || !composer?.userId) return;
    draftsChecked.current = true;
    const { userId, issueId } = composer;
    const drafted = threadRows(root, repliesByParent).find(
      (row) => readCommentDraft(userId, issueId, `reply:${row.item.id}`) != null,
    );
    if (drafted) setReplyTo({ ...drafted, restored: true });
  }, [composer, root, repliesByParent]);

  const renderRow = (row: Row, from = 0) => (
    <div key={row.item.id} className={indentClass(row.depth, from)}>
      <CommentItem
        item={row.item}
        image={(row.item.actorUserId && imageByUserId.get(row.item.actorUserId)) ?? null}
        onReply={answers(row.item) ? () => setReplyTo(row) : undefined}
        canEdit={manages(row.item)}
        canDelete={manages(row.item)}
        viewer={writesLike(row.item) ? viewer : undefined}
        composer={composer}
      />
      <ApprovalCardList approvals={approvals.get(String(row.item.id))} className="ms-8.5 mt-2" />
    </div>
  );

  const renderReplyBox = (from = 0) =>
    replyTo &&
    composer &&
    answers(replyTo.item) && (
      <div className={indentClass(replyTo.depth + 1, from)}>
        <CommentComposer
          key={replyTo.item.id}
          {...composer}
          replyToId={replyTo.item.id}
          replyToName={replyTo.item.actorName}
          onInternal={replyTo.item.internal}
          restored={replyTo.restored}
          onClose={() => setReplyTo(null)}
        />
      </div>
    );

  if (root.internal)
    return (
      <li className={cn(startsBlock ? 'pt-1.5' : '-mt-1', endsBlock && 'pb-1.5')}>
        <InternalCommentBlock starts={startsBlock} ends={endsBlock}>
          <div className="flex flex-col gap-2 py-3">
            {rows.map((row) => renderRow(row))}
            {renderReplyBox()}
          </div>
        </InternalCommentBlock>
      </li>
    );

  return (
    <li className="flex flex-col gap-2 py-1.5">
      {blocksOf(rows).map((block) => {
        const [first] = block;
        if (!first.item.internal) return renderRow(first);
        return (
          <div key={first.item.id} className={cn('my-1', indentClass(first.depth))}>
            <InternalCommentBlock>
              <div className="flex flex-col gap-2 py-3">
                {block.map((row) => renderRow(row, first.depth))}
                {block.some((row) => row.item.id === replyTo?.item.id) &&
                  renderReplyBox(first.depth)}
              </div>
            </InternalCommentBlock>
          </div>
        );
      })}
      {!replyTo?.item.internal && renderReplyBox()}
    </li>
  );
}

// A comment for everyone alone, internal ones in a row together. An internal answer to a comment
// further out starts its own block.
function blocksOf(rows: Row[]): Row[][] {
  const blocks: Row[][] = [];
  for (const row of rows) {
    const block = blocks.at(-1);
    if (block?.[0].item.internal && row.item.internal && row.depth >= block[0].depth)
      block.push(row);
    else blocks.push([row]);
  }
  return blocks;
}

function threadRows(root: FeedItem, repliesByParent: Map<number, FeedItem[]>): Row[] {
  const rows: Row[] = [];
  const collect = (item: FeedItem, depth: number) => {
    rows.push({ item, depth });
    for (const reply of repliesByParent.get(item.id) ?? []) collect(reply, depth + 1);
  };
  collect(root, 0);
  return rows;
}

// Spelled out rather than computed: Tailwind generates only the classes it finds in
// the source.
const INDENT = ['', 'ps-8.5', 'ps-12.5', 'ps-16.5'];
const INDENT_IN_BLOCK = ['', 'ps-4', 'ps-8'];

// The indent of a comment, past that of the block it is in, which starts at depth `from`.
function indentClass(depth: number, from = 0): string {
  const step = Math.min(depth, MAX_INDENT_DEPTH) - Math.min(from, MAX_INDENT_DEPTH);
  return (from === 0 ? INDENT : INDENT_IN_BLOCK)[step];
}
