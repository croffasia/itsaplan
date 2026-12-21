'use client';

import { useTranslations } from 'next-intl';

// What comes to an empty inbox, over its sample. Requests to join reach only the inbox of the
// whole workspace. The cover lets clicks through to the toolbar.
export default function InboxEmpty({ workspace }: { workspace: boolean }) {
  const t = useTranslations('inbox.blank');

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
      <section className="pointer-events-auto w-full max-w-md rounded-2xl bg-card p-6 shadow-lg">
        <h2 className="text-lg font-semibold">{t('title')}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('text')}</p>
        {workspace && <p className="mt-3 text-sm text-muted-foreground">{t('joinRequests')}</p>}
      </section>
    </div>
  );
}
