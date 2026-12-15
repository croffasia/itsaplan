'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Braces, Server, Settings, Settings2, Shield } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { SidebarFooterAction } from '@/cloud';
import { useSession } from '@/lib/auth-client';
import { apiDocsPath, mcpServerPath, workspacePath } from '@/utils/paths';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useSettingsNavGroups } from '@/hooks/useSettingsNavGroups';
import { useSidebarSide } from '@/hooks/useSidebarSide';
import { useApiDocsVisibilityQuery } from '@/services/apiDocs.service';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarRail,
  SidebarSeparator,
} from '@/components/ui/sidebar';
import ProjectSwitcher from '@/components/layout/ProjectSwitcher';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarFavoritesNav from '@/components/layout/SidebarFavoritesNav';
import SidebarHomeGroups from '@/components/layout/SidebarHomeGroups';
import SidebarHomeSections from '@/components/layout/SidebarHomeSections';
import SidebarMainNav from '@/components/layout/SidebarMainNav';
import SidebarSettingsNav from '@/components/layout/SidebarSettingsNav';
import SidebarBrandFooter from '@/components/brand/SidebarBrandFooter';

// The app sidebar. It has three modes driven by the route: the home page's own
// navigation, the main work navigation, and the project settings navigation reached
// through the "Project settings" entry. The project switcher header and the brand mark
// are shared by all of them. Above the mark a project lists its MCP server and the
// "Project settings" entry, and the home page the workspace's settings, God mode and the
// instance's API docs. "Project settings" links to the first settings section the viewer
// may read and switches the sidebar into settings mode. Creating and deleting a project
// live in the team panel on Manage teams, not here.
export default function AppSidebar({
  home,
  projects,
  currentProjectKey,
  onSelectProject,
}: {
  home: boolean;
  projects: Project[];
  currentProjectKey: string | null;
  onSelectProject: (key: string) => void;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const pathname = usePathname();
  const disabled = !currentProjectKey;
  const projectId = projects.find((p) => p.ref === currentProjectKey)?.id ?? null;

  const { data: session } = useSession();
  // The session store can already be filled by the time React hydrates, while the
  // server rendered without it. Reading it only after mount keeps the server and
  // the first client render identical, so the God mode entry does not break
  // hydration.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isGod = mounted && session?.user.role === 'god';
  const showApiDocs = useApiDocsVisibilityQuery().data?.visible === true;
  const workspace = useCurrentWorkspace();
  const workspaceSettingsHref = workspace?.role ? workspacePath(workspace.slug, 'info') : null;

  // Settings mode is on whenever the route matches one of the settings nav items.
  // Members and the AI Team pages are not in those groups, so they keep the main
  // sidebar.
  const settingsNav = useSettingsNavGroups(currentProjectKey);
  const settingsMode = settingsNav.groups.some((g) => g.items.some((i) => i.active));
  const onMcp = pathname.endsWith('/mcp');
  const side = useSidebarSide();

  // The favorites keep one place in the tree for the home page and a project, so going from
  // one to the other does not mount the group again.
  let nav: ReactNode;
  if (!home && settingsMode) nav = <SidebarSettingsNav projectKey={currentProjectKey} />;
  else
    nav = (
      <>
        {home && <SidebarHomeSections />}
        {home && <SidebarHomeGroups place="beforeFavorites" />}
        <SidebarFavoritesNav />
        {home ? (
          <SidebarHomeGroups place="afterFavorites" />
        ) : (
          <SidebarMainNav projectKey={currentProjectKey} projectId={projectId} />
        )}
      </>
    );

  return (
    <Sidebar collapsible="icon" side={side}>
      <SidebarHeader>
        <ProjectSwitcher
          projects={projects}
          currentProjectKey={currentProjectKey}
          onSelectProject={onSelectProject}
        />
      </SidebarHeader>

      <SidebarContent>{nav}</SidebarContent>

      <SidebarFooter>
        {!settingsMode && (!home || showApiDocs || workspaceSettingsHref || isGod) && (
          <>
            <SidebarMenu>
              {!home && (
                <SidebarNavItem
                  href={currentProjectKey ? mcpServerPath(ws, currentProjectKey) : '#'}
                  icon={Server}
                  label={t('mcpServer')}
                  active={onMcp}
                  disabled={disabled}
                />
              )}
              {!home && settingsNav.firstHref && (
                <SidebarNavItem
                  href={settingsNav.firstHref}
                  icon={Settings}
                  label={t('projectSettings')}
                  active={false}
                  disabled={disabled}
                />
              )}
              {home && workspaceSettingsHref && (
                <SidebarNavItem
                  href={workspaceSettingsHref}
                  icon={Settings2}
                  label={t('projectPicker.workspaceSettings')}
                  active={false}
                  disabled={false}
                />
              )}
              {/* Instance administration, only for the owner account. The API
                  enforces the same, so hiding it here is about noise, not access. */}
              {home && isGod && (
                <SidebarNavItem
                  href="/god"
                  icon={Shield}
                  label={t('godMode')}
                  active={false}
                  disabled={false}
                />
              )}
              {home && showApiDocs && (
                <SidebarNavItem
                  href={apiDocsPath(ws)}
                  icon={Braces}
                  label={t('apiDocs')}
                  active={pathname === apiDocsPath(ws)}
                  disabled={false}
                />
              )}
            </SidebarMenu>

            <SidebarSeparator />
          </>
        )}

        <SidebarFooterAction />
        <SidebarBrandFooter />
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
