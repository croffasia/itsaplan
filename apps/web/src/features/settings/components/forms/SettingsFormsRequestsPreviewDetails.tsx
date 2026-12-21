'use client';

import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';

const FACTS = [
  {
    title: 'request',
    rows: [
      { label: 'received', width: '5rem' },
      { label: 'cameThrough', width: '7rem' },
    ],
  },
  {
    title: 'space',
    rows: [
      { label: 'workspace', width: '6rem' },
      { label: 'team', width: '4rem' },
      { label: 'project', width: '7rem' },
    ],
  },
] as const;

const HEADING = 'mb-2.5 text-xs font-medium text-muted-foreground/70';

// The details beside the request: its sender and what they are mailed, where it came from, and
// the workspace, team and project it is in.
export default function SettingsFormsRequestsPreviewDetails() {
  const t = useTranslations('sections.previews.requests');

  return (
    <aside className="hidden w-84 shrink-0 divide-y overflow-hidden bg-sidebar/60 px-5 pt-5 xl:block">
      <section className="pb-4">
        <h3 className={HEADING}>{t('sender')}</h3>
        <div className="flex items-center gap-2.5">
          <span className="size-7 shrink-0 rounded-full ring-[1.5px] ring-input ring-inset" />
          <span className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-2.5 w-40" />
          </span>
        </div>
        <p className="mt-2.5 flex items-start gap-1.5 text-xs text-muted-foreground/70">
          <Mail className="mt-px size-3.5 shrink-0" />
          {t('notify')}
        </p>
      </section>
      {FACTS.map(({ title, rows }) => (
        <section key={title} className="py-4">
          <h3 className={HEADING}>{t(title)}</h3>
          <dl className="grid grid-cols-[minmax(0,104px)_minmax(0,1fr)] items-center gap-x-2 gap-y-1 text-sm leading-6">
            {rows.map(({ label, width }) => (
              <div key={label} className="contents">
                <dt className="truncate text-muted-foreground">{t(label)}</dt>
                <dd>
                  <Skeleton className="h-3" style={{ width }} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </aside>
  );
}
