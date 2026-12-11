import { BookOpenText, Inbox, SquareKanban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useHomeSections } from '@/cloud';
import type { HomeSections } from '@/utils/homeSections';
import { useInboxUnread } from './useInboxUnread';
import { useWorkspaceProjectIds } from './useWorkspaceProjectIds';
import { useWorkspaceSlug } from './useWorkspaceSlug';

// The places under the workspace's Home: the inbox of its projects with their unread count,
// the boards and the Docs over several of its projects, and those an edition adds.
export function useHomeNavSections(): HomeSections {
  const t = useTranslations('nav');
  const projectIds = useWorkspaceProjectIds(useWorkspaceSlug());
  const { data: unread } = useInboxUnread(projectIds ?? []);
  return useHomeSections([
    { slug: 'inbox', label: t('allInbox'), icon: Inbox, badge: unread },
    { slug: 'boards', label: t('boards'), icon: SquareKanban },
    { slug: 'docs', label: t('documents'), icon: BookOpenText },
  ]);
}
