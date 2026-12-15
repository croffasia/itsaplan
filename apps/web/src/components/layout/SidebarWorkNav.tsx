import { usePathname } from 'next/navigation';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useTranslations } from 'next-intl';
import { BookOpenTextIcon } from '@animateicons/react/lucide/book-open-text-icon';
import { InboxIcon } from '@animateicons/react/lucide/inbox-icon';
import { KanbanIcon } from '@animateicons/react/lucide/kanban-icon';
import { LayoutDashboardIcon } from '@animateicons/react/lucide/layout-dashboard-icon';
import { RefreshCwIcon } from '@animateicons/react/lucide/refresh-cw-icon';
import { StickyNoteIcon } from '@animateicons/react/lucide/sticky-note-icon';
import { TargetIcon } from '@animateicons/react/lucide/target-icon';
import { SquareKanban } from 'lucide-react';
import {
  cyclesPath,
  dashboardsPath,
  documentsPath,
  inboxPath,
  initiativesPath,
  notesPath,
  projectPath,
  viewPath,
  workSectionPath,
} from '@/utils/paths';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useWorkSections } from '@/hooks/useSettingsNavGroups';
import { useViewsQuery } from '@/services/views.service';
import { stillMenuIcon } from '@/lib/menuIcon';
import { workSectionsAfter, type WorkAnchor } from '@/utils/settingsSections';
import { viewIcon } from '@/utils/viewIcons';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';
import SidebarWorkGroup from '@/components/layout/SidebarWorkGroup';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

// The sections of the open project, at the top of its panel: the inbox, then work, knowledge and
// insights folding under their labels. An entry appears only when its project feature is on and
// the user may read the section; a 'work' section follows the entry it names, and a group shows
// while any of its entries does.
export default function SidebarWorkNav({
  projectKey,
  projectId,
}: {
  projectKey: string;
  projectId: number | null;
}) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const routeSub = useShellRoute().sub;
  const { can } = usePermissions();
  const features = useProjectFeatures();
  const sectionText = useSettingsSectionText();
  const workSections = useWorkSections().filter((s) => can(s.resource, s.viewAction ?? 'read'));
  const { data: inboxUnread } = useInboxUnread(
    projectId == null ? null : { projectIds: [projectId] },
  );
  const { data: views } = useViewsQuery(projectKey);
  const favorites = views?.filter((v) => v.favorite) ?? [];
  const canReadInitiatives = features.initiatives && can('initiatives', 'read');

  // "Work items" is the default view: active on the project root and any segment
  // that is not one of the other top-level destinations.
  const onWorkItems =
    pathname === projectPath(ws, projectKey) ||
    pathname.startsWith(`${projectPath(ws, projectKey)}/view`) ||
    routeSub === 'issue';

  // With favorites, Work items becomes a sub-list: the unfiltered board plus one
  // entry per favorite view.
  const workItemsSubmenu =
    favorites.length > 0
      ? [
          {
            key: 'all',
            href: projectPath(ws, projectKey),
            icon: SquareKanban,
            label: t('allWorkItems'),
            // Also the entry for a saved view that is not a favorite: it has no
            // row of its own, and the group would otherwise show nothing active.
            active:
              onWorkItems && !favorites.some((v) => pathname === viewPath(ws, projectKey, v.id)),
          },
          ...favorites.map((v) => ({
            key: String(v.id),
            href: viewPath(ws, projectKey, v.id),
            icon: viewIcon(v.icon),
            label: v.name,
            active: pathname === viewPath(ws, projectKey, v.id),
          })),
        ]
      : null;

  const onInitiatives = pathname.startsWith(initiativesPath(ws, projectKey));
  // By the segment after the project key: a team's ref such as "cycles-qa" holds the same words.
  const onSection = (sub: string) => routeSub === sub;
  const after = (anchor: WorkAnchor) =>
    workSectionsAfter(workSections, anchor).map((s) => (
      <SidebarNavItem
        key={s.slug}
        href={workSectionPath(ws, projectKey, s.slug)}
        icon={stillMenuIcon(s.icon)}
        label={sectionText(s.slug).label}
        active={routeSub === s.slug}
        badge={s.badge}
      />
    ));

  const workItems = workItemsSubmenu ? (
    <SidebarNavSubmenu
      key="work-items"
      icon={KanbanIcon}
      label={t('workItems')}
      items={workItemsSubmenu}
    />
  ) : (
    <SidebarNavItem
      key="work-items"
      href={projectPath(ws, projectKey)}
      icon={KanbanIcon}
      label={t('workItems')}
      active={onWorkItems}
    />
  );

  return (
    <>
      <SidebarWorkGroup
        id="main"
        items={[
          <SidebarNavItem
            key="inbox"
            href={inboxPath(ws, projectKey)}
            icon={InboxIcon}
            label={t('inbox')}
            active={pathname.endsWith('/inbox')}
            badge={inboxUnread}
          />,
          ...after('inbox'),
        ]}
      />
      <SidebarWorkGroup
        id="work"
        label={t('work')}
        items={[
          workItems,
          ...after('work-items'),
          features.cycles && can('cycles', 'read') && (
            <SidebarNavItem
              key="cycles"
              href={cyclesPath(ws, projectKey)}
              icon={RefreshCwIcon}
              label={t('cycles')}
              active={onSection('cycles')}
            />
          ),
          ...after('cycles'),
          canReadInitiatives && (
            <SidebarNavItem
              key="initiatives"
              href={initiativesPath(ws, projectKey)}
              icon={TargetIcon}
              label={t('initiatives')}
              active={onInitiatives}
            />
          ),
          ...after('initiatives'),
        ]}
      />
      <SidebarWorkGroup
        id="knowledge"
        label={t('knowledge')}
        items={[
          features.documents && can('documents', 'read') && (
            <SidebarNavItem
              key="documents"
              href={documentsPath(ws, projectKey)}
              icon={BookOpenTextIcon}
              label={t('documents')}
              active={onSection('docs')}
            />
          ),
          ...after('documents'),
          features.notes && can('note_boards', 'read') && (
            <SidebarNavItem
              key="notes"
              href={notesPath(ws, projectKey)}
              icon={StickyNoteIcon}
              label={t('notes')}
              active={onSection('notes')}
            />
          ),
          ...after('notes'),
        ]}
      />
      <SidebarWorkGroup
        id="insights"
        label={t('insights')}
        items={[
          features.dashboards && can('dashboards', 'read') && (
            <SidebarNavItem
              key="dashboards"
              href={dashboardsPath(ws, projectKey)}
              icon={LayoutDashboardIcon}
              label={t('dashboards')}
              active={onSection('dashboards')}
            />
          ),
          ...after('dashboards'),
        ]}
      />
    </>
  );
}
