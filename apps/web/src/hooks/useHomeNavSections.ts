import { Grid2x2CheckIcon } from '@animateicons/react/lucide/grid-2x2-check-icon';
import { FileIcon } from '@animateicons/react/lucide/file-icon';
import { BotIcon } from '@animateicons/react/lucide/bot-icon';
import { ClockIcon } from '@animateicons/react/lucide/clock-icon';
import { BoxIcon } from '@animateicons/react/lucide/box-icon';
import { HouseIcon } from '@animateicons/react/lucide/house-icon';
import { InboxIcon } from '@animateicons/react/lucide/inbox-icon';
import { LayersIcon } from '@animateicons/react/lucide/layers-icon';
import { LayoutDashboardIcon } from '@animateicons/react/lucide/layout-dashboard-icon';
import { MessagesSquareIcon } from '@animateicons/react/lucide/messages-square-icon';
import { ClipboardListIcon } from '@animateicons/react/lucide/clipboard-list-icon';
import { CirclePlayIcon } from '@animateicons/react/lucide/circle-play-icon';
import { StickyNoteIcon } from '@animateicons/react/lucide/sticky-note-icon';
import { Navigation2Icon } from '@animateicons/react/lucide/navigation-2-icon';
import { useTranslations } from 'next-intl';
import { useHomeSections } from '@/cloud';
import { AI_TEAM_SPACE, HOME_SPACE, PROJECTS_SPACE, type HomeSections } from '@/utils/homeSections';
import { homePath } from '@/utils/paths';
import { useApprovalCountsQuery } from '@/services/agentApprovals.service';
import SidebarAgentList from '@/components/layout/SidebarAgentList';
import SidebarProjectTree from '@/components/layout/SidebarProjectTree';
import SidebarAgentRuns from '@/components/layout/SidebarAgentRuns';
import { useCurrentWorkspace } from './useCurrentWorkspace';
import { useDiscussionsUnread } from './useDiscussionsUnread';
import { useHomeReadsWorkItems } from './useHomeReadsWorkItems';
import { useInboxUnread } from './useInboxUnread';
import { useRunningRuns } from './useRunningRuns';
import { useWorkspaceSlug } from './useWorkspaceSlug';

// The workspace's menu: the spaces on the rail, the groups of their panels and the places in
// them. The edition adds its own through useHomeSections in `@/cloud`.
export function useHomeNavSections(): HomeSections {
  const t = useTranslations('nav');
  const matrix = useTranslations('responsibilities');
  const tSections = useTranslations('sections.settings');
  const ws = useWorkspaceSlug();
  const workspace = useCurrentWorkspace();
  const workspaceId = workspace?.id;
  const { data: unread } = useInboxUnread(workspaceId ? { workspaceId } : null);
  const { data: unreadDiscussions } = useDiscussionsUnread(workspaceId ?? null);
  const requests = useApprovalCountsQuery(workspaceId ? { workspaceId } : null).data?.mine;
  // The rail shows on every page, a project's too, so the count is kept live here.
  const running = useRunningRuns(null, true);
  const readsWorkItems = useHomeReadsWorkItems();
  return useHomeSections({
    spaces: [
      {
        key: HOME_SPACE,
        label: t('home'),
        title: workspace?.name ?? '',
        subtitle: t('acrossProjects'),
        icon: HouseIcon,
        href: homePath(ws),
      },
      { key: PROJECTS_SPACE, label: t('projects'), icon: BoxIcon },
      { key: AI_TEAM_SPACE, label: t('aiTeam'), icon: BotIcon, live: running > 0 },
    ],
    groups: [
      { key: 'work', space: HOME_SPACE, label: t('work') },
      { key: 'knowledge', space: HOME_SPACE, label: t('knowledge') },
      { key: 'insights', space: HOME_SPACE, label: t('insights') },
      { key: 'project-tree', space: PROJECTS_SPACE, Component: SidebarProjectTree },
      { key: 'ai-team', space: AI_TEAM_SPACE },
      { key: 'agent-runs', space: AI_TEAM_SPACE, Component: SidebarAgentRuns },
      { key: 'chat-agents', space: AI_TEAM_SPACE, Component: SidebarAgentList },
    ],
    sections: [
      { slug: 'inbox', label: t('allInbox'), icon: InboxIcon, badge: unread },
      { slug: 'requests', label: t('allRequests'), icon: ClipboardListIcon, badge: requests },
      {
        slug: 'discussions',
        label: t('discussions'),
        icon: MessagesSquareIcon,
        badge: unreadDiscussions,
      },
      ...(readsWorkItems
        ? [
            { slug: 'boards', label: t('boards'), icon: LayersIcon, group: 'work' },
            { slug: 'cycles', label: t('cycles'), icon: CirclePlayIcon, group: 'work' },
          ]
        : []),
      { slug: 'initiatives', label: t('initiatives'), icon: Navigation2Icon, group: 'work' },
      { slug: 'docs', label: t('documents'), icon: FileIcon, group: 'knowledge' },
      { slug: 'notes', label: t('notes'), icon: StickyNoteIcon, group: 'knowledge' },
      ...(readsWorkItems
        ? [
            {
              slug: 'dashboards',
              label: t('dashboards'),
              icon: LayoutDashboardIcon,
              group: 'insights',
            },
            {
              slug: 'responsibilities',
              label: matrix('title'),
              icon: Grid2x2CheckIcon,
              group: 'insights',
            },
          ]
        : []),
      { slug: 'agents', label: tSections('ai-agents.label'), icon: BotIcon, group: 'ai-team' },
      { slug: 'schedules', label: tSections('schedules.label'), icon: ClockIcon, group: 'ai-team' },
    ],
  });
}
