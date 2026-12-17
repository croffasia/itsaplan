'use client';

import { Check, ChevronDown, ChevronUp, Clock, Merge, Reply, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const DOCK = [
  { mode: 'reply', Icon: Reply },
  { mode: 'accept', Icon: Check },
  { mode: 'merge', Icon: Merge },
  { mode: 'decline', Icon: X },
  { mode: 'snooze', Icon: Clock },
] as const;

// The request picked: its title, the sender's message, and the dock that replies to it or
// decides on it.
export default function SettingsFormsPreviewRequest() {
  const t = useTranslations('sections.previews.forms');

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b px-4 text-muted-foreground">
        <Skeleton className="me-auto h-3 w-24" />
        <ChevronUp className="size-4" />
        <ChevronDown className="size-4" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-6 pt-5">
        <Skeleton className="h-5 w-3/4" />
        <span className="mt-3 inline-flex h-6 items-center gap-1.5 rounded-full bg-muted ps-2 pe-2.5 text-xs font-medium">
          <span className="size-1.5 rounded-full bg-amber-500" />
          {t('queueTabs.queued')}
        </span>
        <div className="mt-6 flex items-start gap-3">
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <div className="flex h-7 items-center gap-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-2.5 w-10" />
            </div>
            <div className="mt-1 space-y-2.5 rounded-xl bg-card px-4 py-3 shadow-sm">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          </div>
        </div>
      </div>
      <div className="shrink-0 p-4">
        <div className="rounded-xl bg-card shadow-lg">
          <div className="flex flex-wrap items-center gap-0.5 px-1.5 pt-1.5">
            {DOCK.map(({ mode, Icon }) => (
              <span
                key={mode}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted-foreground',
                  mode === 'reply' && 'bg-secondary text-foreground',
                  mode === 'decline' && 'text-destructive',
                  mode === 'snooze' && 'ms-auto',
                )}
              >
                <Icon className="size-3.5 max-xl:hidden" />
                {t(`dock.${mode}`)}
              </span>
            ))}
          </div>
          <div className="px-4 pt-4 pb-3">
            <Skeleton className="h-3 w-1/2" />
            <div className="mt-6 flex justify-end">
              <Skeleton className="h-8 w-20" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
