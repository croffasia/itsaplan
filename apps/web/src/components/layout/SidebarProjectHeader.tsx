import { useState } from 'react';
import { ChevronsUpDown, Users } from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import { useTeamsQuery } from '@/services/teams.service';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import TeamMark from '@/components/common/TeamMark';
import SidebarNewProjectDialog from '@/components/layout/SidebarNewProjectDialog';
import SidebarProjectTeamMenu from '@/components/layout/SidebarProjectTeamMenu';

// The head of a project's panel: its name, key and team, opening the other projects of the team
// and, for the team's owners and managers, a new project in it.
export default function SidebarProjectHeader({
  project,
  onShowProjects,
}: {
  project: Project | undefined;
  onShowProjects: () => void;
}) {
  const { isMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const team = useTeamsQuery().data?.find((one) => one.id === project?.teamId);
  const canCreate = !!team && team.role !== 'member';

  return (
    <SidebarHeader className="h-15 justify-center py-0 group-data-[collapsible=icon]:hidden">
      {project && (
        <SidebarMenu>
          <SidebarMenuItem>
            <Popover modal={isMobile} open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  title={`${project.name} (${project.key}) · ${project.teamName}`}
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <div className="grid min-w-0 flex-1 gap-1 text-start text-sm leading-tight">
                    <span
                      dir="auto"
                      className="truncate font-semibold tracking-tight text-foreground"
                    >
                      {project.name}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        dir="ltr"
                        className="shrink-0 font-mono text-[10px] tracking-wider uppercase"
                      >
                        {project.key}
                      </span>
                      <TeamMark
                        name={project.teamName}
                        image={project.teamImage}
                        icon={<Users className="size-3 shrink-0" />}
                        className="size-3"
                      />
                      <span dir="auto" className="truncate">
                        {project.teamName}
                      </span>
                    </span>
                  </div>
                  <ChevronsUpDown className="ms-auto text-subtle-foreground" />
                </SidebarMenuButton>
              </PopoverTrigger>
              <SidebarProjectTeamMenu
                project={project}
                onPick={() => setOpen(false)}
                onShowProjects={onShowProjects}
                onCreateProject={canCreate ? () => setCreating(true) : undefined}
              />
            </Popover>
          </SidebarMenuItem>
        </SidebarMenu>
      )}
      {creating && project && (
        <SidebarNewProjectDialog teamId={project.teamId} onClose={() => setCreating(false)} />
      )}
    </SidebarHeader>
  );
}
