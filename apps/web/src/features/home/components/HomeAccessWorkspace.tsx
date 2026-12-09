import { ChevronRight } from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { workspaceInitial, workspaceTileStyle } from '@/components/layout/utils/workspaceTile';
import { HOME_ACCESS_ACTION, HOME_ACCESS_ROW } from '../utils/homeAccessRow';
import HomeAccessTeam from './HomeAccessTeam';

// One workspace the user works in, folded; it unfolds to its teams. One with none does not
// unfold.
export default function HomeAccessWorkspace({
  workspace,
  teams,
  projects,
}: {
  workspace: WorkspaceSummary;
  teams: Team[];
  projects: Project[];
}) {
  const label = (
    <>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-foreground text-[11px] font-semibold text-background"
        style={workspaceTileStyle(workspace.color)}
      >
        {workspaceInitial(workspace.name)}
      </span>
      <span dir="auto" className="min-w-0 truncate font-medium">
        {workspace.name}
      </span>
    </>
  );
  if (teams.length === 0) {
    return <li className={`${HOME_ACCESS_ROW} ps-8.5`}>{label}</li>;
  }
  return (
    <li>
      <Collapsible>
        <CollapsibleTrigger className={`group/workspace ${HOME_ACCESS_ACTION} ps-3`}>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-data-[state=open]/workspace:rotate-90 rtl:-scale-x-100" />
          {label}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="flex flex-col">
            {teams.map((team) => (
              <HomeAccessTeam
                key={team.id}
                team={team}
                projects={projects.filter((project) => project.teamId === team.id)}
              />
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
