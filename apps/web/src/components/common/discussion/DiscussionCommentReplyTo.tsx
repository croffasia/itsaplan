import { CornerUpLeft } from 'lucide-react';
import type { DiscussionMessage } from '@/lib/api/endpoints/discussions';

// The message a reply answers, on one line.
export default function DiscussionCommentReplyTo({
  replyTo,
}: {
  replyTo: NonNullable<DiscussionMessage['replyTo']>;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 border-s-2 ps-2.5 text-[13px] text-muted-foreground">
      <CornerUpLeft className="size-3 shrink-0" aria-hidden />
      <span className="truncate" dir="auto">
        {replyTo.authorName && `${replyTo.authorName}: `}
        {replyTo.body}
      </span>
    </div>
  );
}
