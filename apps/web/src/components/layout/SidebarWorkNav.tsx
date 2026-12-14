import { usePathname } from 'next/navigation';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useTranslations } from 'next-intl';
import {
  BookOpenText,
  Inbox,
  LayoutDashboard,
  RefreshCw,
  SquareKanban,
  StickyNote,
  Target,
} from 'lucide-react';
import {
  cyclesPath,
  dashboardsPath,
  documentsPath,
  inboxPath,
  initiativeLink,
  initiativePath,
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
import { useFavoriteInitiativesQuery } from '@/services/initiatives.service';
import { useViewsQuery } from '@/services/views.service';
import { workSectionsAfter, type WorkAnchor } from '@/utils/settingsSections';
import { viewIcon } from '@/utils/viewIcons';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

// The project's sidebar group. An entry appears only when its project feature is on and
// the user may read the section; a 'work' section follows the entry it names.
export default function SidebarWorkNav({
  projectKey,
  projectId,
}: {
  projectKey: string | null;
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
  const disabled = !projectKey;
  const { data: inboxUnread } = useInboxUnread(
    projectId == null ? null : { projectIds: [projectId] },
  );
  const { data: views } = useViewsQuery(projectKey);
  const favorites = views?.filter((v) => v.favorite) ?? [];
  const canReadInitiatives = features.initiatives && can('initiatives', 'read');
  const { data: favoriteInitiatives } = useFavoriteInitiativesQuery(projectKey, canReadInitiatives);

  // "Work items" is the default view: active on the project root and any segment
  // that is not one of the other top-level destinations.
  const onWorkItems =
    !!projectKey &&
    (pathname === projectPath(ws, projectKey) ||
      pathname.startsWith(`${projectPath(ws, projectKey)}/view`) ||
      routeSub === 'issue');

  // With favorites, Work items becomes a sub-list: the unfiltered board plus one
  // entry per favorite view.
  const workItemsSubmenu =
    projectKey && favorites.length > 0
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

  const onInitiatives = !!projectKey && pathname.startsWith(initiativesPath(ws, projectKey));
  // By the segment after the project key: a team's ref such as "cycles-qa" holds the same words.
  const onSection = (sub: string) => !!projectKey && routeSub === sub;
  const isFavoriteInitiativeActive = (id: number) => {
    if (!projectKey) return false;
    const base = initiativePath(ws, projectKey, id);
    return pathname === base || pathname.startsWith(`${base}/`);
  };

  // With favorites, Initiatives becomes a sub-list: all initiatives plus one
  // entry per favorite initiative, opened in this project.
  const initiativesSubmenu =
    projectKey && favoriteInitiatives && favoriteInitiatives.length > 0
      ? [
          {
            key: 'all',
            href: initiativesPath(ws, projectKey),
            icon: Target,
            label: t('allInitiatives'),
            active:
              onInitiatives && !favoriteInitiatives.some((i) => isFavoriteInitiativeActive(i.id)),
          },
          ...favoriteInitiatives.map((i) => ({
            key: String(i.id),
            href: initiativeLink(ws, i.id, projectKey),
            icon: Target,
            label: i.title,
            active: isFavoriteInitiativeActive(i.id),
          })),
        ]
      : null;

  const after = (anchor: WorkAnchor) =>
    workSectionsAfter(workSections, anchor).map((s) => (
      <SidebarNavItem
        key={s.slug}
        href={projectKey ? workSectionPath(ws, projectKey, s.slug) : '#'}
        icon={s.icon}
        label={sectionText(s.slug).label}
        active={routeSub === s.slug}
        disabled={disabled}
        badge={s.badge}
      />
    ));

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('project')}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarNavItem
            href={projectKey ? inboxPath(ws, projectKey) : '#'}
            icon={Inbox}
            label={t('inbox')}
            active={pathname.endsWith('/inbox')}
            disabled={disabled}
            badge={inboxUnread}
          />
          {after('inbox')}
          {features.dashboards && can('dashboards', 'read') && (
            <SidebarNavItem
              href={projectKey ? dashboardsPath(ws, projectKey) : '#'}
              icon={LayoutDashboard}
              label={t('dashboards')}
              active={onSection('dashboards')}
              disabled={disabled}
            />
          )}
          {after('dashboards')}
          {workItemsSubmenu ? (
            <SidebarNavSubmenu
              icon={SquareKanban}
              label={t('workItems')}
              items={workItemsSubmenu}
            />
          ) : (
            <SidebarNavItem
              href={projectKey ? projectPath(ws, projectKey) : '#'}
              icon={SquareKanban}
              label={t('workItems')}
              active={onWorkItems}
              disabled={disabled}
            />
          )}
          {after('work-items')}
          {canReadInitiatives &&
            (initiativesSubmenu ? (
              <SidebarNavSubmenu
                icon={Target}
                label={t('initiatives')}
                items={initiativesSubmenu}
              />
            ) : (
              <SidebarNavItem
                href={projectKey ? initiativesPath(ws, projectKey) : '#'}
                icon={Target}
                label={t('initiatives')}
                active={onInitiatives}
                disabled={disabled}
              />
            ))}
          {after('initiatives')}
          {features.cycles && can('cycles', 'read') && (
            <SidebarNavItem
              href={projectKey ? cyclesPath(ws, projectKey) : '#'}
              icon={RefreshCw}
              label={t('cycles')}
              active={onSection('cycles')}
              disabled={disabled}
            />
          )}
          {after('cycles')}
          {features.documents && can('documents', 'read') && (
            <SidebarNavItem
              href={projectKey ? documentsPath(ws, projectKey) : '#'}
              icon={BookOpenText}
              label={t('documents')}
              active={onSection('docs')}
              disabled={disabled}
            />
          )}
          {after('documents')}
          {features.notes && can('note_boards', 'read') && (
            <SidebarNavItem
              href={projectKey ? notesPath(ws, projectKey) : '#'}
              icon={StickyNote}
              label={t('notes')}
              active={onSection('notes')}
              disabled={disabled}
            />
          )}
          {after('notes')}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
