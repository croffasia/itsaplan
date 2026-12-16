import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import { projectPath } from '@/utils/paths';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { HOME_ACCESS_ACTION, HOME_ACCESS_ROW } from '../utils/homeAccessRow';

// One team under its workspace, folded; it unfolds to its projects, each a link. A team with
// none does not unfold.
export default function HomeAccessTeam({ team, projects }: { team: Team; projects: Project[] }) {
  const name = (
    <span dir="auto" className="min-w-0 truncate">
      {team.name}
    </span>
  );
  if (projects.length === 0) {
    return <li className={`${HOME_ACCESS_ROW} ps-14 text-muted-foreground`}>{name}</li>;
  }
  return (
    <li>
      <Collapsible>
        <CollapsibleTrigger className={`group/team ${HOME_ACCESS_ACTION} ps-8.5`}>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-data-[state=open]/team:rotate-90 rtl:-scale-x-100" />
          {name}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="flex flex-col">
            {projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={projectPath(project.workspaceSlug, project.ref)}
                  className={`${HOME_ACCESS_ACTION} gap-3 ps-14`}
                >
                  <span
                    dir="ltr"
                    className="w-12 shrink-0 truncate font-mono text-xs text-muted-foreground"
                  >
                    {project.key}
                  </span>
                  <span dir="auto" className="min-w-0 truncate">
                    {project.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
