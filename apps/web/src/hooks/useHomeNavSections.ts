import { BookOpenTextIcon } from '@animateicons/react/lucide/book-open-text-icon';
import { BotIcon } from '@animateicons/react/lucide/bot-icon';
import { ClockIcon } from '@animateicons/react/lucide/clock-icon';
import { FolderIcon } from '@animateicons/react/lucide/folder-icon';
import { HouseIcon } from '@animateicons/react/lucide/house-icon';
import { InboxIcon } from '@animateicons/react/lucide/inbox-icon';
import { KanbanIcon } from '@animateicons/react/lucide/kanban-icon';
import { RefreshCwIcon } from '@animateicons/react/lucide/refresh-cw-icon';
import { StickyNoteIcon } from '@animateicons/react/lucide/sticky-note-icon';
import { TargetIcon } from '@animateicons/react/lucide/target-icon';
import { useTranslations } from 'next-intl';
import { useHomeSections } from '@/cloud';
import {
  AI_TEAM_SPACE,
  HOME_FAVORITES,
  HOME_SPACE,
  PROJECTS_SPACE,
  type HomeSections,
} from '@/utils/homeSections';
import { homePath } from '@/utils/paths';
import { useRunningRunsQuery } from '@/services/runnerQueue.service';
import SidebarAgentList from '@/components/layout/SidebarAgentList';
import SidebarFavoritesNav from '@/components/layout/SidebarFavoritesNav';
import SidebarProjectTree from '@/components/layout/SidebarProjectTree';
import SidebarRunningRuns from '@/components/layout/SidebarRunningRuns';
import { useCurrentWorkspace } from './useCurrentWorkspace';
import { useInboxUnread } from './useInboxUnread';
import { useWorkspaceSlug } from './useWorkspaceSlug';

// The workspace's menu: the spaces on the rail, the groups of their panels and the places in
// them. The edition adds its own through useHomeSections in `@/cloud`.
export function useHomeNavSections(): HomeSections {
  const t = useTranslations('nav');
  const tSections = useTranslations('sections.settings');
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id;
  const { data: unread } = useInboxUnread(workspaceId ? { workspaceId } : null);
  const running = useRunningRunsQuery(null, true).data ?? 0;
  return useHomeSections({
    spaces: [
      { key: HOME_SPACE, label: t('home'), icon: HouseIcon, href: homePath(ws) },
      { key: PROJECTS_SPACE, label: t('projects'), icon: FolderIcon },
      { key: AI_TEAM_SPACE, label: t('aiTeam'), icon: BotIcon, live: running > 0 },
    ],
    groups: [
      { key: HOME_FAVORITES, space: HOME_SPACE, Component: SidebarFavoritesNav },
      { key: 'projects', space: HOME_SPACE, label: t('acrossProjects') },
      { key: 'project-tree', space: PROJECTS_SPACE, Component: SidebarProjectTree },
      { key: 'ai-team', space: AI_TEAM_SPACE },
      { key: 'running', space: AI_TEAM_SPACE, Component: SidebarRunningRuns },
      { key: 'chat-agents', space: AI_TEAM_SPACE, Component: SidebarAgentList },
    ],
    sections: [
      { slug: 'inbox', label: t('allInbox'), icon: InboxIcon, badge: unread },
      { slug: 'boards', label: t('boards'), icon: KanbanIcon, group: 'projects' },
      { slug: 'initiatives', label: t('initiatives'), icon: TargetIcon, group: 'projects' },
      { slug: 'cycles', label: t('cycles'), icon: RefreshCwIcon, group: 'projects' },
      { slug: 'docs', label: t('documents'), icon: BookOpenTextIcon, group: 'projects' },
      { slug: 'notes', label: t('notes'), icon: StickyNoteIcon, group: 'projects' },
      { slug: 'agents', label: tSections('ai-agents.label'), icon: BotIcon, group: 'ai-team' },
      { slug: 'schedules', label: tSections('schedules.label'), icon: ClockIcon, group: 'ai-team' },
    ],
  });
}
