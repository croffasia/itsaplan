import {
  BookOpenText,
  Bot,
  Clock3,
  Inbox,
  RefreshCw,
  SquareKanban,
  StickyNote,
  Target,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useHomeSections } from '@/cloud';
import { HOME_FAVORITES, type HomeSections } from '@/utils/homeSections';
import { useCurrentWorkspace } from './useCurrentWorkspace';
import { useInboxUnread } from './useInboxUnread';

// The menu under the workspace's Home: its inbox with the unread count at the top, the favorites,
// then the boards, the initiatives, the cycles, the Docs and the notes over several of its
// projects in a Projects group, the agent schedules and the agents in an AI Team group, and what an
// edition adds.
export function useHomeNavSections(): HomeSections {
  const t = useTranslations('nav');
  const tSections = useTranslations('sections.settings');
  const workspaceId = useCurrentWorkspace()?.id;
  const { data: unread } = useInboxUnread(workspaceId ? { workspaceId } : null);
  return useHomeSections({
    sections: [
      { slug: 'inbox', label: t('allInbox'), icon: Inbox, badge: unread },
      { slug: 'boards', label: t('boards'), icon: SquareKanban, group: 'projects' },
      { slug: 'initiatives', label: t('initiatives'), icon: Target, group: 'projects' },
      { slug: 'cycles', label: t('cycles'), icon: RefreshCw, group: 'projects' },
      { slug: 'docs', label: t('documents'), icon: BookOpenText, group: 'projects' },
      { slug: 'notes', label: t('notes'), icon: StickyNote, group: 'projects' },
      {
        slug: 'schedules',
        label: tSections('schedules.label'),
        icon: Clock3,
        group: 'ai-team',
      },
      { slug: 'agents', label: tSections('ai-agents.label'), icon: Bot, group: 'ai-team' },
    ],
    groups: [
      { key: HOME_FAVORITES, label: t('favorites.title') },
      { key: 'projects', label: t('projects') },
      { key: 'ai-team', label: t('aiTeam') },
    ],
  });
}
