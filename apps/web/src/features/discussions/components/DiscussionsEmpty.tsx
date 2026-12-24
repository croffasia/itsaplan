import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { accountPath } from '@/utils/accountSections';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import DiscussionsEmptyArt from './DiscussionsEmptyArt';

// What discussions are, for a person who follows none, and the settings that say what they
// follow on their own.
export default function DiscussionsEmpty() {
  const t = useTranslations('discussions.empty');
  return (
    <div className="flex h-full min-h-0">
      <EmptyState art={<DiscussionsEmptyArt />} title={t('title')} description={t('description')}>
        <Button variant="ghost" size="sm" asChild>
          <Link href={accountPath('notifications')}>
            <Bell />
            {t('settings')}
          </Link>
        </Button>
      </EmptyState>
    </div>
  );
}
