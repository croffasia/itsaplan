import { usePathname } from 'next/navigation';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useTranslations } from 'next-intl';
import {
  BookOpenText,
  CalendarClock,
  CirclePlay,
  Inbox,
  LayoutDashboard,
  RefreshCw,
  SquareKanban,
  StickyNote,
  Target,
} from 'lucide-react';
import {
  cyclePath,
  cyclesPath,
  dashboardsPath,
  documentsPath,
  inboxPath,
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
import { usePlannedCyclesQuery } from '@/services/cycles.service';
import { useViewsQuery } from '@/services/views.service';
import { workSectionsAfter, type WorkAnchor } from '@/utils/settingsSections';
import { viewIcon } from '@/utils/viewIcons';
import { SidebarGroup, SidebarGroupContent, SidebarMenu } from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';

// The top sidebar group. An entry appears only when its project feature is on and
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
  const routeSub = useShellRoute().sub;
  const { can } = usePermissions();
  const features = useProjectFeatures();
  const sectionText = useSettingsSectionText();
  const workSections = useWorkSections().filter((s) => can(s.resource, s.viewAction ?? 'read'));
  const disabled = !projectKey;
  const { data: inboxUnread } = useInboxUnread(projectKey, projectId);
  const { data: views } = useViewsQuery(projectKey);
  const favorites = views?.filter((v) => v.favorite) ?? [];
  const canReadInitiatives = features.initiatives && can('initiatives', 'read');
  const { data: favoriteInitiatives } = useFavoriteInitiativesQuery(projectKey, canReadInitiatives);
  const canReadCycles = features.cycles && can('cycles', 'read');
  const { data: plannedCycles } = usePlannedCyclesQuery(canReadCycles ? projectKey : null);

  // "Work items" is the default view: active on the project root and any segment
  // that is not one of the other top-level destinations.
  const onWorkItems =
    !!projectKey &&
    (pathname === projectPath(projectKey) ||
      pathname.startsWith(`${projectPath(projectKey)}/view`) ||
      routeSub === 'issue');

  // With favorites, Work items becomes a sub-list: the unfiltered board plus one
  // entry per favorite view.
  const workItemsSubmenu =
    projectKey && favorites.length > 0
      ? [
          {
            key: 'all',
            href: projectPath(projectKey),
            icon: SquareKanban,
            label: t('allWorkItems'),
            // Also the entry for a saved view that is not a favorite: it has no
            // row of its own, and the group would otherwise show nothing active.
            active: onWorkItems && !favorites.some((v) => pathname === viewPath(projectKey, v.id)),
          },
          ...favorites.map((v) => ({
            key: String(v.id),
            href: viewPath(projectKey, v.id),
            icon: viewIcon(v.icon),
            label: v.name,
            active: pathname === viewPath(projectKey, v.id),
          })),
        ]
      : null;

  const onInitiatives = !!projectKey && pathname.startsWith(initiativesPath(projectKey));
  const isFavoriteInitiativeActive = (id: number) => {
    if (!projectKey) return false;
    const base = initiativePath(projectKey, id);
    return pathname === base || pathname.startsWith(`${base}/`);
  };

  // With favorites, Initiatives becomes a sub-list: all initiatives plus one
  // entry per favorite initiative.
  const initiativesSubmenu =
    projectKey && favoriteInitiatives && favoriteInitiatives.length > 0
      ? [
          {
            key: 'all',
            href: initiativesPath(projectKey),
            icon: Target,
            label: t('allInitiatives'),
            active:
              onInitiatives && !favoriteInitiatives.some((i) => isFavoriteInitiativeActive(i.id)),
          },
          ...favoriteInitiatives.map((i) => ({
            key: String(i.id),
            href: initiativePath(projectKey, i.id),
            icon: Target,
            label: i.title,
            active: isFavoriteInitiativeActive(i.id),
          })),
        ]
      : null;

  // Cycles becomes a sub-list once a cycle is running or planned: all cycles, the
  // running one, and the next one to start. The planned list is sorted by start date.
  const onCycles = !!projectKey && pathname.startsWith(cyclesPath(projectKey));
  const currentCycle = plannedCycles?.find((c) => c.status === 'active');
  const upcomingCycle = plannedCycles?.find((c) => c.status === 'upcoming');
  const cycleLinks = [
    { key: 'current', icon: CirclePlay, label: t('currentCycle'), cycle: currentCycle },
    { key: 'upcoming', icon: CalendarClock, label: t('upcomingCycle'), cycle: upcomingCycle },
  ].flatMap(({ cycle, ...item }) =>
    cycle && projectKey ? [{ ...item, href: cyclePath(projectKey, cycle.id) }] : [],
  );
  const cyclesSubmenu =
    projectKey && cycleLinks.length > 0
      ? [
          {
            key: 'all',
            href: cyclesPath(projectKey),
            icon: RefreshCw,
            label: t('allCycles'),
            active: onCycles && !cycleLinks.some((c) => pathname.startsWith(c.href)),
          },
          ...cycleLinks.map((c) => ({ ...c, active: pathname.startsWith(c.href) })),
        ]
      : null;

  const after = (anchor: WorkAnchor) =>
    workSectionsAfter(workSections, anchor).map((s) => (
      <SidebarNavItem
        key={s.slug}
        href={projectKey ? workSectionPath(projectKey, s.slug) : '#'}
        icon={s.icon}
        label={sectionText(s.slug).label}
        active={routeSub === s.slug}
        disabled={disabled}
        badge={s.badge}
      />
    ));

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarNavItem
            href={projectKey ? inboxPath(projectKey) : '#'}
            icon={Inbox}
            label={t('inbox')}
            active={pathname.endsWith('/inbox')}
            disabled={disabled}
            badge={inboxUnread}
          />
          {after('inbox')}
          {features.dashboards && can('dashboards', 'read') && (
            <SidebarNavItem
              href={projectKey ? dashboardsPath(projectKey) : '#'}
              icon={LayoutDashboard}
              label={t('dashboards')}
              active={pathname.includes('/dashboard')}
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
              href={projectKey ? projectPath(projectKey) : '#'}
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
                href={projectKey ? initiativesPath(projectKey) : '#'}
                icon={Target}
                label={t('initiatives')}
                active={onInitiatives}
                disabled={disabled}
              />
            ))}
          {after('initiatives')}
          {canReadCycles &&
            (cyclesSubmenu ? (
              <SidebarNavSubmenu icon={RefreshCw} label={t('cycles')} items={cyclesSubmenu} />
            ) : (
              <SidebarNavItem
                href={projectKey ? cyclesPath(projectKey) : '#'}
                icon={RefreshCw}
                label={t('cycles')}
                active={onCycles}
                disabled={disabled}
              />
            ))}
          {after('cycles')}
          {features.documents && can('documents', 'read') && (
            <SidebarNavItem
              href={projectKey ? documentsPath(projectKey) : '#'}
              icon={BookOpenText}
              label={t('documents')}
              active={pathname.includes('/docs')}
              disabled={disabled}
            />
          )}
          {after('documents')}
          {features.notes && can('note_boards', 'read') && (
            <SidebarNavItem
              href={projectKey ? notesPath(projectKey) : '#'}
              icon={StickyNote}
              label={t('notes')}
              active={pathname.includes('/notes')}
              disabled={disabled}
            />
          )}
          {after('notes')}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
