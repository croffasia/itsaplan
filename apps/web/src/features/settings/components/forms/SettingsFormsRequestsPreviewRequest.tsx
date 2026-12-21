'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDuration } from '@/utils/dates';
import SettingsFormsRequestsPreviewDock from './SettingsFormsRequestsPreviewDock';
import SettingsFormsRequestsPreviewMessage from './SettingsFormsRequestsPreviewMessage';

const ANSWERS = [
  { label: '4rem', lines: ['55%'] },
  { label: '6rem', lines: ['100%', '90%', '60%'] },
  { label: '5rem', lines: ['35%'] },
];

// The request picked: its title and how long it has waited, the answers its sender sent, a
// member's reply mailed to them, and the dock under them.
export default function SettingsFormsRequestsPreviewRequest() {
  const t = useTranslations('sections.previews.requests');

  return (
    <div className="flex min-w-0 flex-1 flex-col max-md:hidden">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4 text-muted-foreground">
        <Skeleton className="me-auto h-3 w-24" />
        <ChevronUp className="size-4" />
        <ChevronDown className="size-4" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-8 pt-7">
        <div className="mx-auto max-w-3xl">
          <Skeleton className="h-5 w-2/3" />
          <span className="mt-3 inline-flex h-6 items-center gap-1.5 rounded-full bg-muted ps-2 pe-2.5 text-xs font-medium">
            <span className="size-1.5 rounded-full bg-amber-500" />
            {t('waiting', { age: formatDuration(12 * 60_000) })}
          </span>
          <div className="mt-6 flex flex-col gap-5">
            <SettingsFormsRequestsPreviewMessage outside>
              <div className="flex flex-col gap-3">
                {ANSWERS.map(({ label, lines }) => (
                  <div key={label} className="space-y-2">
                    <Skeleton className="h-2.5" style={{ width: label }} />
                    {lines.map((width, at) => (
                      <Skeleton key={at} className="h-3" style={{ width }} />
                    ))}
                  </div>
                ))}
              </div>
            </SettingsFormsRequestsPreviewMessage>
            <SettingsFormsRequestsPreviewMessage mailed>
              <div className="space-y-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </SettingsFormsRequestsPreviewMessage>
          </div>
        </div>
      </div>
      <SettingsFormsRequestsPreviewDock />
    </div>
  );
}
