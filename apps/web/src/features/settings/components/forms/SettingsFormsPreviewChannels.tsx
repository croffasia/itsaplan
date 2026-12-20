'use client';

import { Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import SettingsFormsPreviewForm from './SettingsFormsPreviewForm';
import SettingsFormsPreviewPane from './SettingsFormsPreviewPane';

const CHANNELS = [
  { title: '55%', link: '4rem' },
  { title: '70%', link: '6rem' },
  { title: '40%', link: '5rem' },
];

// The project's channels, the first picked, over its form as a sender sees it.
export default function SettingsFormsPreviewChannels() {
  const t = useTranslations('sections.previews.forms');

  return (
    <SettingsFormsPreviewPane
      icon={Send}
      title={t('channels')}
      hint={t('channelsHint')}
      className="max-md:hidden"
    >
      <div className="flex h-full flex-col">
        <ul className="border-b">
          {CHANNELS.map(({ title, link }, at) => (
            <li
              key={title}
              className={cn(
                'flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0',
                at === 0 && 'bg-accent/50',
              )}
            >
              <span className="min-w-0 flex-1">
                <Skeleton className="h-3.5" style={{ width: title }} />
                <span
                  dir="ltr"
                  className="mt-1.5 flex items-center gap-0.5 text-xs text-muted-foreground"
                >
                  /p/forms/
                  <Skeleton className="h-2.5" style={{ width: link }} />
                </span>
              </span>
              <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
            </li>
          ))}
        </ul>
        <div className="min-h-0 flex-1 overflow-hidden bg-muted/40 [mask-image:linear-gradient(to_bottom,#000_75%,transparent)] p-5">
          <SettingsFormsPreviewForm />
        </div>
      </div>
    </SettingsFormsPreviewPane>
  );
}
