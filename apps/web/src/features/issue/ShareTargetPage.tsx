'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { readSharedDraft, type SharedDraft } from './utils/sharedDraft';
import ShareTargetProject from './components/create/ShareTargetProject';

export default function ShareTargetPage({ id }: { id: string }) {
  const t = useTranslations('issue');
  const common = useTranslations('common');
  useDocumentTitle(t('create.title'));
  const router = useRouter();
  const [draft, setDraft] = useState<SharedDraft | null>();
  useEffect(() => {
    let active = true;
    async function load() {
      const cache = await window.caches.open('itsaplan-share-target-v1');
      return readSharedDraft(id, cache);
    }
    void load()
      .catch(() => null)
      .then((result) => {
        if (active) setDraft(result);
      });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md space-y-5 rounded-xl border bg-background p-5 shadow-sm">
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <Share2 className="size-5 text-muted-foreground" />
          {t('create.title')}
        </h1>
        {draft === undefined ? (
          <p role="status">{common('loading')}</p>
        ) : !draft || draft.description.length > 50_000 ? (
          <>
            <p role="alert" className="text-sm text-muted-foreground">
              {draft || id === 'too-long'
                ? t('shareTarget.tooLong')
                : id === 'too-large'
                  ? t('shareTarget.tooLarge')
                  : t('shareTarget.unavailable')}
            </p>
            <Button onClick={() => router.replace('/')}>{common('close')}</Button>
          </>
        ) : (
          <ShareTargetProject draft={draft} onExpired={() => setDraft(null)} />
        )}
      </div>
    </main>
  );
}
