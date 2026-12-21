'use client';

import { Braces, ChevronDown, ClipboardList, Server } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/utils/dates';

const MINUTE = 60_000;

const TABS = [
  { tab: 'queued', count: 4 },
  { tab: 'inProgress', count: 2 },
  { tab: 'snoozed', count: 1 },
  { tab: 'decided', count: 0 },
] as const;

// Where each request came from: a form, the API or MCP.
const ROWS = [
  { Icon: ClipboardList, path: '5rem', title: '80%', from: '45%', minutes: 12 },
  { Icon: ClipboardList, path: '6rem', title: '65%', from: '55%', minutes: 47 },
  { Icon: Braces, path: '4rem', title: '75%', from: '35%', minutes: 95 },
  { Icon: ClipboardList, path: '5rem', title: '55%', from: '50%', minutes: 180 },
  { Icon: Server, path: '6rem', title: '70%', from: '40%', minutes: 320 },
  { Icon: ClipboardList, path: '4rem', title: '60%', from: '45%', minutes: 1440 },
  { Icon: Braces, path: '5rem', title: '85%', from: '30%', minutes: 2880 },
  { Icon: ClipboardList, path: '6rem', title: '50%', from: '50%', minutes: 4320 },
];

// The requests waiting, under the scope's filter and the tabs with their counts, the first picked.
export default function SettingsFormsRequestsPreviewList() {
  const tForms = useTranslations('sections.previews.forms');
  const t = useTranslations('sections.previews.requests');

  return (
    <div className="flex w-full min-w-0 flex-col md:max-w-sm md:border-e">
      <div className="px-4 pt-3">
        <span className="inline-flex h-7 items-center gap-2 rounded-md bg-muted px-2.5 text-muted-foreground">
          <Skeleton className="h-2.5 w-20" />
          <ChevronDown className="size-3.5" />
        </span>
        <div className="mt-2 flex h-8 items-center gap-4 text-[13px] text-muted-foreground">
          {TABS.map(({ tab, count }, at) => (
            <span
              key={tab}
              className={cn(
                'flex h-full items-center gap-1.5',
                at === 0 && 'border-b-2 border-foreground font-medium text-foreground',
              )}
            >
              {tab === 'inProgress' ? t('inProgress') : tForms(`queueTabs.${tab}`)}
              {count > 0 && (
                <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                  {count}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-hidden border-t">
        {ROWS.map(({ Icon, path, title, from, minutes }, at) => (
          <li
            key={at}
            className={cn('flex flex-col gap-1.5 border-b px-4 py-3', at === 0 && 'bg-accent')}
          >
            <span className="flex items-center gap-3 ps-7">
              <Skeleton className="h-2.5" style={{ width: path }} />
              <span className="ms-auto text-xs text-muted-foreground tabular-nums">
                {formatDuration(minutes * MINUTE)}
              </span>
            </span>
            <span className="flex items-start gap-3">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5" style={{ width: title }} />
                <Skeleton className="h-2.5" style={{ width: from }} />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
