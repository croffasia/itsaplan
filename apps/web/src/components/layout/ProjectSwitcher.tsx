import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Project } from '@/lib/api/endpoints/projects';
import { isTeamRef, type AllProjectsScope } from '@/utils/paths';
import { useSession } from '@/lib/auth-client';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { qk } from '@/services/queryKeys';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { SidebarMenu, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import ProjectSwitcherTrigger from './ProjectSwitcherTrigger';
import ProjectSwitcherMenu from './ProjectSwitcherMenu';
import { useProjectSwitcherPreferences } from './hooks/useProjectSwitcherPreferences';
import { useRecentProjects } from './hooks/useRecentProjects';

// What the list beside the workspaces shows: the starred and recently opened projects,
// the hidden ones, or the projects of one team, by its id.
export type ProjectSwitcherScope = 'recent' | 'hidden' | number;

export default function ProjectSwitcher({
  projects,
  currentProjectKey,
  allProjects = null,
  allProjectsName = null,
  onSelectProject,
  onOpenAllProjects,
}: {
  projects: Project[];
  currentProjectKey: string | null;
  // The All projects scope the route is in, and the name of its team or workspace.
  allProjects?: AllProjectsScope | null;
  allProjectsName?: string | null;
  onSelectProject: (key: string) => void;
  onOpenAllProjects: (scope: AllProjectsScope) => void;
}) {
  const { isMobile } = useSidebar();
  const teamsQuery = useTeamsQuery();
  const teams = teamsQuery.data ?? [];
  const workspaces = useWorkspacesQuery().data ?? [];
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const preferences = useProjectSwitcherPreferences(session?.user.id);
  const recent = useRecentProjects(session?.user.id);
  const current = projects.find((project) => project.ref === currentProjectKey);
  const [open, setOpen] = useState(false);
  const [pickedWorkspaceId, setPickedWorkspaceId] = useState<number | null>(null);
  const [scope, setScope] = useState<ProjectSwitcherScope>('recent');

  const currentId = current?.id;
  const { record } = recent;
  useEffect(() => {
    if (currentId !== undefined) record(currentId);
  }, [currentId, record]);

  const allProjectsTeam =
    allProjects?.kind === 'team'
      ? teams.find((team) => isTeamRef(team, allProjects.teamRef))
      : undefined;
  const currentTeamId = allProjectsTeam?.id ?? current?.teamId;
  // A project reaches its workspace through its team, so nothing is narrowed until the
  // teams have loaded.
  const currentWorkspaceId =
    allProjects?.kind === 'workspace'
      ? allProjects.workspaceId
      : teams.find((team) => team.id === currentTeamId)?.workspaceId;
  const workspace = teamsQuery.data
    ? (workspaces.find((entry) => entry.id === (pickedWorkspaceId ?? currentWorkspaceId)) ??
      workspaces[0])
    : undefined;
  const workspaceTeams = workspace
    ? teams.filter((team) => team.workspaceId === workspace.id)
    : teams;
  const currentTeam = workspaceTeams.find((team) => team.id === currentTeamId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover
          modal={isMobile}
          open={open}
          onOpenChange={(value) => {
            setOpen(value);
            if (!value) return;
            setPickedWorkspaceId(null);
            setScope(allProjectsTeam?.id ?? 'recent');
            void queryClient.invalidateQueries({ queryKey: qk.projects });
          }}
        >
          <PopoverTrigger asChild>
            <ProjectSwitcherTrigger
              current={current}
              allProjects={allProjects}
              allProjectsName={allProjectsName}
            />
          </PopoverTrigger>
          <ProjectSwitcherMenu
            workspaces={workspaces}
            workspace={workspace}
            teams={workspaceTeams}
            currentTeam={currentTeam}
            scope={scope}
            onScopeChange={setScope}
            onPickWorkspace={(workspaceId) => {
              setPickedWorkspaceId(workspaceId);
              setScope('recent');
            }}
            currentProjectKey={currentProjectKey}
            allProjects={allProjects}
            onOpenAllProjects={(scope) => {
              setOpen(false);
              onOpenAllProjects(scope);
            }}
            recentIds={recent.ids}
            preferences={preferences}
            onSelectProject={(key) => {
              setOpen(false);
              onSelectProject(key);
            }}
            onClose={() => setOpen(false)}
          />
        </Popover>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
