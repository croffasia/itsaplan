import { BookOpenText, Inbox, RefreshCw, SquareKanban, StickyNote, Target } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useHomeSections } from '@/cloud';
import type { HomeSections } from '@/utils/homeSections';
import { useInboxUnread } from './useInboxUnread';
import { useWorkspaceProjectIds } from './useWorkspaceProjectIds';
import { useWorkspaceSlug } from './useWorkspaceSlug';

// The places over several of the workspace's projects. The sidebar lists them in a group of their
// own, below the favorites.
export const HOME_PROJECT_PLACES = ['boards', 'initiatives', 'cycles', 'docs', 'notes'];

// The places under the workspace's Home: the inbox of its projects with their unread count,
// the boards, the initiatives, the cycles, the Docs and the notes over several of its projects,
// and those an edition adds.
export function useHomeNavSections(): HomeSections {
  const t = useTranslations('nav');
  const projectIds = useWorkspaceProjectIds(useWorkspaceSlug());
  const { data: unread } = useInboxUnread(projectIds ?? []);
  return useHomeSections([
    { slug: 'inbox', label: t('allInbox'), icon: Inbox, badge: unread },
    { slug: 'boards', label: t('boards'), icon: SquareKanban },
    { slug: 'initiatives', label: t('initiatives'), icon: Target },
    { slug: 'cycles', label: t('cycles'), icon: RefreshCw },
    { slug: 'docs', label: t('documents'), icon: BookOpenText },
    { slug: 'notes', label: t('notes'), icon: StickyNote },
  ]);
}
