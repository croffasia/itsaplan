'use client';

import { ClipboardList } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { cn } from '@/lib/utils';
import SettingsFormsPreviewPane from './SettingsFormsPreviewPane';
import SettingsFormsPreviewRequest from './SettingsFormsPreviewRequest';

const TABS = ['queued', 'snoozed', 'decided'] as const;

const ROWS = [
  { title: '75%', from: '45%' },
  { title: '60%', from: '55%' },
  { title: '85%', from: '35%' },
  { title: '50%', from: '50%' },
  { title: '70%', from: '40%' },
  { title: '65%', from: '50%' },
  { title: '80%', from: '30%' },
  { title: '55%', from: '45%' },
  { title: '75%', from: '35%' },
  { title: '60%', from: '55%' },
];

// The project's Requests page: the requests waiting on the left, the first one open beside them.
export default function SettingsFormsPreviewQueue() {
  const t = useTranslations('sections.previews.forms');
  const text = useSettingsSectionText()('forms');

  return (
    <SettingsFormsPreviewPane icon={ClipboardList} title={text.label} hint={t('queueHint')}>
      <div className="flex h-full">
        <div className="flex w-56 shrink-0 flex-col border-e xl:w-72">
          <div className="flex h-10 shrink-0 items-center gap-4 border-b px-4 text-[13px] text-muted-foreground">
            {TABS.map((tab, at) => (
              <span
                key={tab}
                className={cn(
                  'flex h-full items-center',
                  at === 0 && 'border-b-2 border-foreground font-medium text-foreground',
                )}
              >
                {t(`queueTabs.${tab}`)}
              </span>
            ))}
          </div>
          <ul className="min-h-0 flex-1 overflow-hidden">
            {ROWS.map(({ title, from }, at) => (
              <li
                key={at}
                className={cn(
                  'flex items-start gap-3 border-b px-4 py-3',
                  at === 0 && 'bg-accent/50',
                )}
              >
                <Skeleton className="mt-0.5 size-4 shrink-0 rounded-full" />
                <span className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3.5" style={{ width: title }} />
                  <Skeleton className="h-2.5" style={{ width: from }} />
                </span>
                <Skeleton className="mt-0.5 h-2.5 w-6 shrink-0" />
              </li>
            ))}
          </ul>
        </div>
        <SettingsFormsPreviewRequest />
      </div>
    </SettingsFormsPreviewPane>
  );
}
