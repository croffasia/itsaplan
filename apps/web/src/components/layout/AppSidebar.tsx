'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import { useShellRoute } from '@/hooks/useShellRoute';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { useSidebarSide } from '@/hooks/useSidebarSide';
import {
  AI_TEAM_SPACE,
  HOME_SPACE,
  PROJECT_SPACE,
  PROJECTS_SPACE,
  sectionSpace,
  spaceGroups,
} from '@/utils/homeSections';
import { Sidebar, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import SidebarNewAgent from '@/components/layout/SidebarNewAgent';
import SidebarNewProject from '@/components/layout/SidebarNewProject';
import SidebarProjectHeader from '@/components/layout/SidebarProjectHeader';
import SidebarProjectPanel from '@/components/layout/SidebarProjectPanel';
import SidebarResizeGrip from '@/components/layout/SidebarResizeGrip';
import SidebarSettingsNav from '@/components/layout/SidebarSettingsNav';
import SidebarSpaceGroup from '@/components/layout/SidebarSpaceGroup';
import SidebarSpacePanel from '@/components/layout/SidebarSpacePanel';
import SidebarSpaceRail from '@/components/layout/SidebarSpaceRail';
import { useRecordRecentProject } from './hooks/useRecordRecentProject';
import { useSidebarSpace } from './hooks/useSidebarSpace';

// The whole sidebar, the rail included.
const SIDEBAR_WIDTH = { initial: 288, min: 256, max: 480 };

// The plus in the head of a space's panel.
const SPACE_ACTIONS: Record<string, ReactNode> = {
  [PROJECTS_SPACE]: <SidebarNewProject />,
  [AI_TEAM_SPACE]: <SidebarNewAgent />,
};

// The app sidebar: the rail of spaces and the panel of the one shown. A page shows the panel of
// its space: a project page the project's own panel, a page under Home the space of its place. A
// place of its own on the rail, such as the inbox, has no panel: the sidebar keeps the rail and
// the page takes the room. A space picked on the rail shows until the page changes or its button
// is pressed again. On a project settings page the panel keeps the project's head and lists the
// settings sections. Folded, the sidebar keeps the rail and the panel's icons. A locked
// workspace keeps only its tile and the tools on the rail.
// The panels share the width the user dragged the sidebar to; the wrapper carries it to the
// sidebar's parts without taking a box of its own.
export default function AppSidebar({
  home,
  projects,
  currentProjectKey,
}: {
  home: boolean;
  projects: Project[];
  currentProjectKey: string | null;
}) {
  const menu = useHomeNavSections();
  const { sub } = useShellRoute();
  const { setOpen, isMobile, state } = useSidebar();
  const { width, setWidth } = usePersistedWidth(
    'sidebar:width',
    SIDEBAR_WIDTH.initial,
    SIDEBAR_WIDTH.min,
    SIDEBAR_WIDTH.max,
  );
  const [resizing, setResizing] = useState(false);
  const locked = !!useCurrentWorkspace()?.locked;
  const currentProject = projects.find((one) => one.ref === currentProjectKey);
  useRecordRecentProject(currentProject?.id);
  const side = useSidebarSide();
  const settingsNav = useSettingsNavGroups(currentProjectKey);
  const settingsMode = !home && settingsNav.groups.some((g) => g.items.some((i) => i.active));
  const pageSpace = home ? sectionSpace(menu, sub) : PROJECT_SPACE;
  const [shown, pickSpace] = useSidebarSpace(pageSpace);
  // Whether picking the project list opened a folded sidebar, so that hiding it folds it back.
  const [unfolded, setUnfolded] = useState(false);
  // The phone's sheet is as wide either way, so it keeps Home's panel rather than a gap.
  const space = shown ?? (isMobile ? HOME_SPACE : null);
  const shownSpace = menu.spaces.find((one) => one.key === space);
  const title = shownSpace?.title ?? shownSpace?.label;
  // A folded sidebar stays folded from space to space. The project list has no icons to fold to,
  // so picking it opens the sidebar.
  const showSpace = (key: string) => {
    pickSpace(key);
    const opens = key === PROJECTS_SPACE && state === 'collapsed';
    setUnfolded(opens);
    if (opens) setOpen(true);
  };

  let panel: ReactNode = null;
  if (locked) panel = null;
  else if (space === PROJECT_SPACE && currentProjectKey && settingsMode)
    panel = (
      <SidebarSpacePanel
        header={
          <SidebarProjectHeader
            project={currentProject}
            onShowProjects={() => showSpace(PROJECTS_SPACE)}
          />
        }
      >
        <SidebarSettingsNav projectKey={currentProjectKey} />
      </SidebarSpacePanel>
    );
  else if (space === PROJECT_SPACE && currentProjectKey)
    panel = (
      <SidebarProjectPanel
        projectKey={currentProjectKey}
        project={currentProject}
        onShowProjects={() => showSpace(PROJECTS_SPACE)}
      />
    );
  else if (space && space !== PROJECT_SPACE)
    panel = (
      <SidebarSpacePanel
        title={title}
        subtitle={shownSpace?.subtitle}
        action={SPACE_ACTIONS[space]}
      >
        {spaceGroups(menu, space).map((group) =>
          group.Component ? (
            <group.Component key={group.key} />
          ) : (
            <SidebarSpaceGroup key={group.key} group={group} />
          ),
        )}
      </SidebarSpacePanel>
    );

  // The project list has no icons, and its starred projects are on the rail, so folded it leaves
  // the rail alone.
  const railOnly = !panel || (state === 'collapsed' && !isMobile && space === PROJECTS_SPACE);

  // Pressed again, a space's button gives the page its own panel back, or hides the panel when it
  // is the page's own.
  const toggleSpace = (key: string) => {
    if (shown !== key || railOnly) {
      showSpace(key);
      return;
    }
    pickSpace(pageSpace === key ? null : pageSpace);
    if (unfolded && key === PROJECTS_SPACE) setOpen(false);
  };

  return (
    <div
      className="contents"
      data-sidebar-resizing={resizing || undefined}
      style={{ '--sidebar-width': `${width}px` } as CSSProperties}
    >
      <Sidebar collapsible="icon" side={side} className="border-divider">
        <div
          className="flex min-h-0 flex-1 overflow-x-clip"
          data-sidebar-panel={railOnly ? 'none' : undefined}
        >
          <SidebarSpaceRail
            menu={menu}
            space={shown}
            onPickSpace={showSpace}
            onToggleSpace={toggleSpace}
            projects={projects}
            currentProjectKey={currentProjectKey}
            locked={locked}
          />
          {!railOnly && panel}
        </div>
        {panel && state === 'expanded' && !isMobile ? (
          <SidebarResizeGrip
            width={width}
            onResize={setWidth}
            onResizing={setResizing}
            onReset={() => setWidth(SIDEBAR_WIDTH.initial)}
          />
        ) : (
          <SidebarRail />
        )}
      </Sidebar>
    </div>
  );
}
