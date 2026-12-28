import { usePathname } from 'next/navigation';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useTranslations } from 'next-intl';
import { FileIcon } from '@animateicons/react/lucide/file-icon';
import { InboxIcon } from '@animateicons/react/lucide/inbox-icon';
import { CopyIcon } from '@animateicons/react/lucide/copy-icon';
import { LayoutDashboardIcon } from '@animateicons/react/lucide/layout-dashboard-icon';
import { CirclePlayIcon } from '@animateicons/react/lucide/circle-play-icon';
import { StickyNoteIcon } from '@animateicons/react/lucide/sticky-note-icon';
import { Navigation2Icon } from '@animateicons/react/lucide/navigation-2-icon';
import {
  cyclesPath,
  dashboardsPath,
  documentsPath,
  inboxPath,
  initiativesPath,
  notesPath,
  projectPath,
  workSectionPath,
} from '@/utils/paths';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useWorkSections } from '@/hooks/useSettingsNavGroups';
import { stillMenuIcon } from '@/lib/menuIcon';
import { workSectionsAfter, type WorkAnchor } from '@/utils/settingsSections';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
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
  const workSections = useWorkSections().filter(
    (s) => s.slug === 'reports' || can(s.resource, s.viewAction ?? 'read'),
  );
  const { data: inboxUnread } = useInboxUnread(
    projectId == null ? null : { projectIds: [projectId] },
  );
  const canReadInitiatives = features.initiatives && can('initiatives', 'read');

  // "Work items" is the default view: active on the project root and any segment
  // that is not one of the other top-level destinations.
  const onWorkItems =
    pathname === projectPath(ws, projectKey) ||
    pathname.startsWith(`${projectPath(ws, projectKey)}/view`) ||
    routeSub === 'issue';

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

  const workItems = (
    <SidebarNavItem
      key="work-items"
      href={projectPath(ws, projectKey)}
      icon={CopyIcon}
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
          can('work_items', 'read') && workItems,
          ...after('work-items'),
          features.cycles && can('cycles', 'read') && (
            <SidebarNavItem
              key="cycles"
              href={cyclesPath(ws, projectKey)}
              icon={CirclePlayIcon}
              label={t('cycles')}
              active={onSection('cycles')}
            />
          ),
          ...after('cycles'),
          canReadInitiatives && (
            <SidebarNavItem
              key="initiatives"
              href={initiativesPath(ws, projectKey)}
              icon={Navigation2Icon}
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
              icon={FileIcon}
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
