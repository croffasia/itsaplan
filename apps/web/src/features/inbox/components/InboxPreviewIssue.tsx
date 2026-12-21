'use client';

import { SECTION_PREVIEW_CONTENT_CLASS } from '@/components/common/page/SectionPreview';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const DESCRIPTION = ['100%', '92%', '60%'];
const ACTIVITY = ['45%', '35%', '55%'];

// The issue the first sample row of an empty inbox opens.
export default function InboxPreviewIssue() {
  return (
    <div
      className={cn(
        SECTION_PREVIEW_CONTENT_CLASS,
        'hidden min-w-0 flex-1 flex-col opacity-40 md:flex',
      )}
      aria-hidden
    >
      <div className="flex h-11 shrink-0 items-center border-b px-6 xl:px-10">
        <Skeleton className="h-2.5 w-24" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-6 xl:px-10">
        <div className="mx-auto max-w-3xl">
          <Skeleton className="h-6 w-2/3" />
          <div className="mt-4 flex gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <div className="mt-8 space-y-2.5">
            {DESCRIPTION.map((width) => (
              <Skeleton key={width} className="h-3" style={{ width }} />
            ))}
          </div>
          <div className="mt-10 space-y-4 border-t pt-6">
            {ACTIVITY.map((width) => (
              <div key={width} className="flex items-center gap-3">
                <span className="size-6 shrink-0 rounded-full ring-[1.5px] ring-input ring-inset" />
                <Skeleton className="h-2.5" style={{ width }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
