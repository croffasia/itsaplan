'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useReturnPath } from '@/hooks/useReturnPath';
import { Button } from '@/components/ui/button';

// The back link of a page outside the app shell: the shell page the user came from.
export default function PageBackButton() {
  const t = useTranslations('common');
  const href = useReturnPath();
  return (
    <Button asChild variant="ghost" size="icon" className="size-8" title={t('back')}>
      <Link href={href}>
        <ArrowLeft />
      </Link>
    </Button>
  );
}
