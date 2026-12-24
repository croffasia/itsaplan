import { usePathname } from 'next/navigation';
import type { Project } from '@/lib/api/endpoints/projects';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeRail, PROJECT_SPACE, PROJECTS_SPACE, type HomeMenu } from '@/utils/homeSections';
import { homeSectionPath, isPathWithin } from '@/utils/paths';
import SidebarRailButton from '@/components/layout/SidebarRailButton';
import SidebarRailFavorites from '@/components/layout/SidebarRailFavorites';
import SidebarRailProjects from '@/components/layout/SidebarRailProjects';
import SidebarRailTools from '@/components/layout/SidebarRailTools';
import SidebarWorkspaceMenu from '@/components/layout/SidebarWorkspaceMenu';

// The rail: the workspace menu, the spaces and the places of their own, the star that opens the
// favorites, the starred projects, then the tools. A place is marked while its page is open and no
// panel shows, a space while its panel shows, and a project while its own panel does. Projects
// stands for an open project that is not starred.
export default function SidebarSpaceRail({
  menu,
  space,
  onPickSpace,
  onToggleSpace,
  projects,
  currentProjectKey,
  locked,
}: {
  menu: HomeMenu;
  space: string | null;
  onPickSpace: (key: string) => void;
  onToggleSpace: (key: string) => void;
  projects: Project[];
  currentProjectKey: string | null;
  locked: boolean;
}) {
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const items = homeRail(menu);
  const isOn = (href: string) => isPathWithin(pathname, href);
  const linkOn = (slug: string) => space === null && isOn(homeSectionPath(ws, slug));
  const starred = projects
    .filter((p) => p.workspaceSlug === ws && p.isFavorite && !p.isHidden)
    .sort((a, b) => a.name.localeCompare(b.name));
  const projectOn = space === PROJECT_SPACE;
  const spaceOn = (key: string) =>
    space === key ||
    (key === PROJECTS_SPACE && projectOn && !starred.some((p) => p.ref === currentProjectKey));

  return (
    <div className="flex w-14 shrink-0 flex-col items-center gap-1.5 border-e border-sidebar-border py-3">
      <div className="mb-2.5">
        <SidebarWorkspaceMenu project={projects.find((p) => p.ref === currentProjectKey)} />
      </div>
      {!locked &&
        items.map((item) =>
          'space' in item ? (
            <SidebarRailButton
              key={`space:${item.space.key}`}
              icon={item.space.icon}
              label={item.space.label}
              href={item.space.href}
              active={spaceOn(item.space.key)}
              live={item.space.live}
              // The button of a space with a page of its own is a link to it, never a switch.
              onClick={() =>
                item.space.href ? onPickSpace(item.space.key) : onToggleSpace(item.space.key)
              }
            />
          ) : (
            <SidebarRailButton
              key={`place:${item.section.slug}`}
              icon={item.section.icon}
              label={item.section.label}
              href={homeSectionPath(ws, item.section.slug)}
              active={linkOn(item.section.slug)}
              badge={item.section.badge}
            />
          ),
        )}
      {!locked && <SidebarRailFavorites />}
      {!locked && (
        <SidebarRailProjects
          projects={starred}
          currentProjectKey={projectOn ? currentProjectKey : null}
          // From another project's page the link opens the project's own; the pick matters only on
          // the open project, where the Projects list may show in its place.
          onOpen={() => currentProjectKey && onPickSpace(PROJECT_SPACE)}
        />
      )}
      <SidebarRailTools />
    </div>
  );
}
