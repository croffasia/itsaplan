'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { accountPath } from '@/utils/accountSections';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import InboxEmptyArt from './InboxEmptyArt';

// What comes to an empty inbox, and where to have it sent outside the app too.
export default function InboxEmpty() {
  const t = useTranslations('inbox.blank');
  return (
    <EmptyState art={<InboxEmptyArt />} title={t('title')} description={t('text')} docs="inbox">
      <Button variant="ghost" size="sm" asChild>
        <Link href={accountPath('notifications')}>
          <Bell />
          {t('settings')}
        </Link>
      </Button>
    </EmptyState>
  );
}
