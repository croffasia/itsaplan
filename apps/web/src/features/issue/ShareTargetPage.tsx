'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { SHARED_DRAFTS_CACHE } from '@/utils/sharedDrafts';
import { DESCRIPTION_LIMIT, readSharedDraft, type SharedDraft } from './utils/sharedDraft';
import ShareTargetCard from './components/create/ShareTargetCard';
import ShareTargetProject from './components/create/ShareTargetProject';

export default function ShareTargetPage({ id }: { id: string }) {
  const t = useTranslations('issue');
  useDocumentTitle(t('create.title'));
  const router = useRouter();
  const [draft, setDraft] = useState<SharedDraft | null>();
  useEffect(() => {
    let active = true;
    async function load() {
      const cache = await window.caches.open(SHARED_DRAFTS_CACHE);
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

  if (draft && draft.description.length <= DESCRIPTION_LIMIT)
    return <ShareTargetProject draft={draft} />;

  function failure() {
    if (draft === undefined) return null;
    if (draft || id === 'too-long') return t('shareTarget.tooLong');
    if (id === 'too-large') return t('shareTarget.tooLarge');
    return t('shareTarget.unavailable');
  }

  return <ShareTargetCard failure={failure()} onClose={() => router.replace('/')} />;
}
