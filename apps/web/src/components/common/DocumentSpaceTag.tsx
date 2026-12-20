import { Building2 } from 'lucide-react';
import type { DocumentSpace } from '@/lib/api/endpoints/documents';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { cn } from '@/lib/utils';
import TeamMark from './TeamMark';
import WorkspaceMark from './WorkspaceMark';

// Where a page is, in a list of pages from several Docs, marked as the Docs rail marks it: a
// project by its key, a team's own pages by the team's mark and name, the workspace's by its name.
export default function DocumentSpaceTag({
  space,
  className,
}: {
  space: DocumentSpace;
  className?: string;
}) {
  const projects = useProjectsQuery().data;
  const teams = useTeamsQuery().data;
  const workspaces = useWorkspacesQuery().data;

  if (space.projectId !== null) {
    const project = projects?.find((one) => one.id === space.projectId);
    if (!project) return null;
    return (
      <span
        dir="ltr"
        title={project.name}
        className={cn('shrink-0 font-mono text-xs text-muted-foreground', className)}
      >
        {project.key}
      </span>
    );
  }
  const team = space.teamId !== null ? teams?.find((one) => one.id === space.teamId) : undefined;
  const workspace =
    space.teamId === null ? workspaces?.find((one) => one.id === space.workspaceId) : undefined;
  const name = team?.name ?? workspace?.name;
  if (!name) return null;
  return (
    <span
      className={cn(
        'flex max-w-40 min-w-0 shrink-0 items-center gap-1.5 text-xs text-muted-foreground',
        className,
      )}
    >
      {team ? (
        <TeamMark name={name} image={team.image} small />
      ) : (
        <WorkspaceMark
          name={name}
          color={workspace?.color ?? null}
          image={workspace?.image}
          icon={<Building2 className="size-3.5! shrink-0" />}
          className="size-3.5 rounded-[3px] text-[8px]"
        />
      )}
      <span className="truncate" dir="auto">
        {name}
      </span>
    </span>
  );
}
