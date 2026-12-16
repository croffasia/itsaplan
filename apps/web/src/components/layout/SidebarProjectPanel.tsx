import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { canStarProject } from '@/utils/projectStar';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import ProjectStarButton from '@/components/layout/ProjectStarButton';
import SidebarProjectAiTeam from '@/components/layout/SidebarProjectAiTeam';
import SidebarProjectFoot from '@/components/layout/SidebarProjectFoot';
import SidebarProjectHeader from '@/components/layout/SidebarProjectHeader';
import SidebarProjectManage from '@/components/layout/SidebarProjectManage';
import SidebarSpacePanel from '@/components/layout/SidebarSpacePanel';
import SidebarWorkNav from '@/components/layout/SidebarWorkNav';

// The open project's panel: the way back to all the projects and, apart from it, the project's
// star, then its sections, its AI Team and the pages that run it, and below the scroll its MCP
// server and settings. The sections render from the route's key, so the panel holds its place
// while the project list loads.
export default function SidebarProjectPanel({
  projectKey,
  project,
  onShowProjects,
}: {
  projectKey: string;
  project: Project | undefined;
  onShowProjects: () => void;
}) {
  const t = useTranslations('nav');
  return (
    <SidebarSpacePanel
      header={<SidebarProjectHeader project={project} onShowProjects={onShowProjects} />}
      foot={<SidebarProjectFoot projectKey={projectKey} />}
    >
      <SidebarGroup className="pb-0">
        <SidebarGroupContent className="flex items-center justify-between gap-2">
          <SidebarMenu className="w-auto">
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={onShowProjects}
                tooltip={t('allProjects')}
                className="h-7 w-auto text-xs text-sidebar-foreground/50 [&>svg]:size-3.5"
              >
                <ArrowLeft />
                <span>{t('allProjects')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          {project && canStarProject(project) && (
            <ProjectStarButton project={project} className="group-data-[collapsible=icon]:hidden" />
          )}
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarWorkNav projectKey={projectKey} projectId={project?.id ?? null} />
      <SidebarProjectAiTeam projectKey={projectKey} />
      <SidebarProjectManage projectKey={projectKey} />
    </SidebarSpacePanel>
  );
}
