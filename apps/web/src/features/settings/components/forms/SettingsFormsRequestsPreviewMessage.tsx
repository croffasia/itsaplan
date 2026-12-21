'use client';

import type { ReactNode } from 'react';
import { Mail } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

// One message of the conversation: the sender's on a card under an outlined avatar, a member's on
// the page, with the line that says it was mailed.
export default function SettingsFormsRequestsPreviewMessage({
  outside = false,
  mailed = false,
  children,
}: {
  outside?: boolean;
  mailed?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      {outside ? (
        <span className="size-7 shrink-0 rounded-full ring-[1.5px] ring-input ring-inset" />
      ) : (
        <Skeleton className="size-7 shrink-0 rounded-full" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex h-7 items-center gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-2.5 w-12" />
        </div>
        <div className={outside ? 'mt-1 rounded-xl bg-card px-4 py-3 shadow-sm' : 'mt-1.5'}>
          {children}
        </div>
        {mailed && (
          <div className="mt-2 flex items-center gap-1.5 text-muted-foreground/70">
            <Mail className="size-3.5 shrink-0" />
            <Skeleton className="h-2.5 w-28" />
          </div>
        )}
      </div>
    </div>
  );
}
