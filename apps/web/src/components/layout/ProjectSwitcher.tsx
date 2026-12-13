import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useQueryClient } from '@tanstack/react-query';
import type { Project } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { qk } from '@/services/queryKeys';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { SidebarMenu, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import ProjectSwitcherTrigger from './ProjectSwitcherTrigger';
import ProjectSwitcherMenu from './ProjectSwitcherMenu';
import { useProjectSwitcherPreferences } from './hooks/useProjectSwitcherPreferences';
import { useRecentProjects } from './hooks/useRecentProjects';

// The sidebar is on every page, so the form loads only when a project is created here.
const NewProjectModal = dynamic(() => import('./NewProjectModal'));

// What the list beside the workspaces shows: the starred and recently opened projects,
// the hidden ones, or the projects of one team, by its id.
export type ProjectSwitcherScope = 'recent' | 'hidden' | number;

export default function ProjectSwitcher({
  projects,
  currentProjectKey,
  onSelectProject,
}: {
  projects: Project[];
  currentProjectKey: string | null;
  onSelectProject: (key: string) => void;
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
  const currentWorkspace = useCurrentWorkspace();
  const [open, setOpen] = useState(false);
  const [pickedWorkspaceId, setPickedWorkspaceId] = useState<number | null>(null);
  const [scope, setScope] = useState<ProjectSwitcherScope>('recent');
  const [newProjectTeamId, setNewProjectTeamId] = useState<number | null>(null);

  const currentId = current?.id;
  const { record } = recent;
  useEffect(() => {
    if (currentId !== undefined) record(currentId);
  }, [currentId, record]);

  // The list opens on the workspace the page is in; another one picked in the list only
  // shows its projects. A project reaches its workspace through its team, so nothing is
  // narrowed until the teams have loaded.
  const workspace = teamsQuery.data
    ? (workspaces.find((entry) => entry.id === pickedWorkspaceId) ??
      currentWorkspace ??
      workspaces[0])
    : undefined;
  const workspaceTeams = workspace
    ? teams.filter((team) => team.workspaceId === workspace.id)
    : teams;
  const currentTeam = workspaceTeams.find((team) => team.id === current?.teamId);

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
            setScope('recent');
            void queryClient.invalidateQueries({ queryKey: qk.projects });
          }}
        >
          <PopoverTrigger asChild>
            <ProjectSwitcherTrigger
              current={current}
              workspace={currentWorkspace}
              projects={projects.filter(
                (project) => project.workspaceSlug === currentWorkspace?.slug,
              )}
            />
          </PopoverTrigger>
          <ProjectSwitcherMenu
            workspaces={workspaces}
            currentWorkspace={currentWorkspace}
            projects={projects}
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
            recentIds={recent.ids}
            preferences={preferences}
            onSelectProject={(key) => {
              setOpen(false);
              onSelectProject(key);
            }}
            onCreateProject={(teamId) => {
              setOpen(false);
              setNewProjectTeamId(teamId);
            }}
            onClose={() => setOpen(false)}
          />
        </Popover>
        {newProjectTeamId != null && (
          <NewProjectModal
            teamId={newProjectTeamId}
            onClose={() => setNewProjectTeamId(null)}
            onCreated={(created) => {
              setNewProjectTeamId(null);
              onSelectProject(created.ref);
            }}
          />
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
