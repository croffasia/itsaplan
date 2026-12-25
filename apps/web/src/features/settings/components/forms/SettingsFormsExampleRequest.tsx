'use client';

import { Check, Clock, Merge, Reply, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Avatar from '@/components/common/Avatar';
import { cn } from '@/lib/utils';
import { EXAMPLE_SENDER } from './exampleSender';

const DOCK = [
  { mode: 'reply', Icon: Reply },
  { mode: 'accept', Icon: Check },
  { mode: 'merge', Icon: Merge },
  { mode: 'decline', Icon: X },
  { mode: 'snooze', Icon: Clock },
] as const;

// The request the form makes: its title, the sender's message, and the dock that replies to it or
// decides on it.
export default function SettingsFormsExampleRequest() {
  const t = useTranslations('sections.previews.forms');

  return (
    <div className="flex flex-1 flex-col">
      <p className="text-lg font-semibold">{t('subjectValue')}</p>
      <span className="mt-2 inline-flex h-6 items-center gap-1.5 self-start rounded-full bg-muted ps-2 pe-2.5 text-xs font-medium">
        <span className="size-1.5 rounded-full bg-amber-500" />
        {t('waiting')}
      </span>
      <div className="mt-5 flex items-start gap-3">
        <Avatar name={EXAMPLE_SENDER.name} className="size-7 text-[11px]" />
        <div className="min-w-0 flex-1">
          <p className="flex h-7 items-center text-sm font-medium">{EXAMPLE_SENDER.name}</p>
          <p className="mt-1 rounded-xl bg-card px-4 py-3 text-sm shadow-sm">{t('detailsValue')}</p>
        </div>
      </div>
      <div className="mt-auto pt-6">
        <div className="rounded-xl bg-card shadow-sm">
          <div className="flex flex-wrap items-center gap-0.5 px-1.5 pt-1.5">
            {DOCK.map(({ mode, Icon }) => (
              <span
                key={mode}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted-foreground',
                  mode === 'reply' && 'bg-secondary text-foreground',
                  mode === 'decline' && 'text-destructive',
                )}
              >
                <Icon className="size-3.5" />
                {t(`dock.${mode}`)}
              </span>
            ))}
          </div>
          <div className="flex items-end justify-between gap-3 px-4 pt-3 pb-3">
            <span className="min-h-12 text-sm text-muted-foreground">
              {t('replyTo', { name: EXAMPLE_SENDER.name })}
            </span>
            <span className="inline-flex h-8 shrink-0 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">
              {t('send')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
