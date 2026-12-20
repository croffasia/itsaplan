'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { returnPath } from '@/utils/returnPath';
import { Button } from '@/components/ui/button';

const subscribe = () => () => {};

// The back link of a page outside the app shell: the shell page the user came from.
export default function PageBackButton() {
  const t = useTranslations('common');
  // The server has no session storage, so its markup links the start page.
  const href = useSyncExternalStore(subscribe, returnPath, () => '/');
  return (
    <Button asChild variant="ghost" size="icon" className="size-8" title={t('back')}>
      <Link href={href}>
        <ArrowLeft />
      </Link>
    </Button>
  );
}
