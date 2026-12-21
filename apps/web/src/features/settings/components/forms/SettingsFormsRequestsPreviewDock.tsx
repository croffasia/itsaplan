'use client';

import { Check, Clock, Mail, Merge, Reply, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const DOCK = [
  { mode: 'reply', Icon: Reply, key: 'R' },
  { mode: 'accept', Icon: Check, key: 'A' },
  { mode: 'merge', Icon: Merge, key: 'M' },
  { mode: 'decline', Icon: X, key: 'D' },
  { mode: 'snooze', Icon: Clock, key: 'H' },
] as const;

// The one place a request is acted on, each decision a tab with its key, open on a reply.
export default function SettingsFormsRequestsPreviewDock() {
  const t = useTranslations('sections.previews.forms');

  return (
    <div className="shrink-0 px-8 pb-6">
      <div className="mx-auto max-w-3xl rounded-xl bg-card shadow-lg">
        <div className="flex flex-wrap items-center gap-0.5 px-1.5 pt-1.5">
          {DOCK.map(({ mode, Icon, key }) => (
            <span
              key={mode}
              className={cn(
                'flex h-7.5 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted-foreground',
                mode === 'reply' && 'bg-secondary text-foreground',
                mode === 'decline' && 'text-destructive',
                mode === 'snooze' && 'ms-auto',
              )}
            >
              <Icon className="size-4 max-lg:hidden" />
              {t(`dock.${mode}`)}
              <kbd className="rounded bg-foreground/10 px-1 font-sans text-[11px] opacity-70 max-lg:hidden">
                {key}
              </kbd>
            </span>
          ))}
        </div>
        <div className="px-4 pt-4">
          <Skeleton className="h-3 w-3/5" />
        </div>
        <div className="flex items-center gap-1.5 px-4 pt-9 pb-3 text-muted-foreground/70">
          <Mail className="size-3.5 shrink-0" />
          <Skeleton className="me-auto h-2.5 w-40" />
          <span className="flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">
            {t('dock.reply')}
          </span>
        </div>
      </div>
    </div>
  );
}
