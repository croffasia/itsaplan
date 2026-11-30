'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Braces, Server, Shield } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { SidebarFooterAction } from '@/cloud';
import { useSession } from '@/lib/auth-client';
import { apiDocsPath, godPath, mcpServerPath, type AllProjectsScope } from '@/utils/paths';
import { GOD_SECTIONS } from '@/utils/godSections';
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
import SidebarAllProjectsNav from '@/components/layout/SidebarAllProjectsNav';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarMainNav from '@/components/layout/SidebarMainNav';
import SidebarSettingsNav from '@/components/layout/SidebarSettingsNav';
import SidebarBrandFooter from '@/components/brand/SidebarBrandFooter';

// The app sidebar. It has two modes driven by the route: the main work
// navigation, and the project settings navigation reached through the "Project
// settings" entry. The project switcher header and the footer (API docs, MCP
// server, brand mark) are shared by both modes. Creating and deleting a project
// live in the team panel on Manage teams, not here. In All projects the body lists
// the sections that work across projects, and the footer leaves out the project pages.
export default function AppSidebar({
  projects,
  currentProjectKey,
  allProjects,
  allProjectsName,
  onSelectProject,
  onOpenAllProjects,
}: {
  projects: Project[];
  currentProjectKey: string | null;
  allProjects: AllProjectsScope | null;
  allProjectsName: string | null;
  onSelectProject: (key: string) => void;
  onOpenAllProjects: (scope: AllProjectsScope) => void;
}) {
  const t = useTranslations('nav');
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

  // Settings mode is on whenever the route matches one of the settings nav items.
  // Members and the AI Team pages are not in those groups, so they keep the main
  // sidebar.
  const settingsNav = useSettingsNavGroups(currentProjectKey);
  const settingsMode = settingsNav.groups.some((g) => g.items.some((i) => i.active));
  const onApiDocs = pathname.endsWith('/api');
  const onMcp = pathname.endsWith('/mcp');
  const side = useSidebarSide();

  return (
    <Sidebar collapsible="icon" side={side}>
      <SidebarHeader>
        <ProjectSwitcher
          projects={projects}
          currentProjectKey={currentProjectKey}
          allProjects={allProjects}
          allProjectsName={allProjectsName}
          onSelectProject={onSelectProject}
          onOpenAllProjects={onOpenAllProjects}
        />
      </SidebarHeader>

      <SidebarContent>
        {allProjects ? (
          <SidebarAllProjectsNav scope={allProjects} />
        ) : settingsMode ? (
          <SidebarSettingsNav projectKey={currentProjectKey} />
        ) : (
          <SidebarMainNav projectKey={currentProjectKey} projectId={projectId} />
        )}
      </SidebarContent>

      <SidebarFooter>
        {!settingsMode && (!allProjects || isGod) && (
          <>
            <SidebarMenu>
              {showApiDocs && !allProjects && (
                <SidebarNavItem
                  href={currentProjectKey ? apiDocsPath(currentProjectKey) : '#'}
                  icon={Braces}
                  label={t('apiDocs')}
                  active={onApiDocs}
                  disabled={disabled}
                />
              )}
              {!allProjects && (
                <SidebarNavItem
                  href={currentProjectKey ? mcpServerPath(currentProjectKey) : '#'}
                  icon={Server}
                  label={t('mcpServer')}
                  active={onMcp}
                  disabled={disabled}
                />
              )}
              {/* Instance administration, only for the owner account. The API
                  enforces the same, so hiding it here is about noise, not access. */}
              {isGod && (
                <SidebarNavItem
                  href={godPath(GOD_SECTIONS[0]!.slug)}
                  icon={Shield}
                  label={t('godMode')}
                  active={false}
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
