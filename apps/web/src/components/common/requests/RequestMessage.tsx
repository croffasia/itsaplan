'use client';

import type { ReactNode } from 'react';
import { Mail } from 'lucide-react';
import Avatar from '@/components/common/Avatar';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { formatDateTime } from '@/utils/dates';

// One message of a request's conversation. One from `outside` is on a card and under an outlined
// avatar, so nobody takes it for a member's. `note` says where a member's message went, `mark`
// stands in place of the avatar.
export default function RequestMessage({
  name,
  image,
  mark,
  outside = false,
  card = outside,
  via,
  at,
  note,
  mailed,
  children,
}: {
  name: string;
  image?: string | null;
  mark?: ReactNode;
  outside?: boolean;
  card?: boolean;
  via?: string;
  at: string;
  note?: string;
  mailed?: boolean;
  children: ReactNode;
}) {
  const relativeTime = useRelativeTime();
  return (
    <article className="flex items-start gap-3">
      {mark ?? (
        <Avatar
          name={name}
          image={outside ? null : image}
          className={
            outside
              ? 'size-7 text-[11px] text-foreground ring-[1.5px] ring-input ring-inset'
              : 'size-7 text-[11px]'
          }
          style={outside ? { backgroundColor: 'transparent' } : undefined}
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <span dir="auto" className="font-medium">
            {name}
          </span>
          {via && <span className="text-muted-foreground">{via}</span>}
          <time
            dateTime={at}
            title={formatDateTime(at)}
            className="text-xs text-muted-foreground/70 tabular-nums"
          >
            {relativeTime(at)}
          </time>
        </p>
        <div
          dir="auto"
          className={
            card
              ? 'mt-1 rounded-xl bg-card px-4 py-3 text-sm break-words shadow-sm'
              : 'mt-0.5 text-sm break-words'
          }
        >
          {children}
        </div>
        {note && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground/70">
            {mailed && <Mail className="size-3.5 shrink-0" />}
            {note}
          </p>
        )}
      </div>
    </article>
  );
}
