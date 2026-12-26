'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import RelativeTime from '@/components/common/RelativeTime';
import { cn } from '@/lib/utils';

// What happened to a request, as a line of its conversation. `after` follows the time, such as a
// link to the log of an agent's work.
export default function RequestEvent({
  icon: Icon,
  danger,
  at,
  after,
  children,
}: {
  icon: LucideIcon;
  danger?: boolean;
  at: string;
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 ps-1.5 text-sm text-muted-foreground [&_b]:font-medium [&_b]:text-foreground">
      <span
        className={cn(
          'grid size-4 shrink-0 place-items-center rounded-full bg-secondary text-foreground',
          danger && 'text-destructive',
        )}
      >
        <Icon className="size-2.5" strokeWidth={3} />
      </span>
      <span className="min-w-0">{children}</span>
      <RelativeTime value={at} className="shrink-0 text-xs text-muted-foreground/70 tabular-nums" />
      {after}
    </div>
  );
}
