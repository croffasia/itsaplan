import { Inbox, SquareKanban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useHomeSections } from '@/cloud';
import type { HomeSections } from '@/utils/homeSections';
import { useInboxUnread } from './useInboxUnread';

// The places under Home: the inbox of all projects with the unread count of every project,
// the boards over several projects, and those an edition adds.
export function useHomeNavSections(): HomeSections {
  const t = useTranslations('nav');
  const { data: unread } = useInboxUnread(null);
  return useHomeSections([
    { slug: 'inbox', label: t('allInbox'), icon: Inbox, badge: unread },
    { slug: 'boards', label: t('boards'), icon: SquareKanban },
  ]);
}
