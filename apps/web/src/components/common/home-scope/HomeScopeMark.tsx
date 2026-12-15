import { cn } from '@/lib/utils';
import ProjectMark from '@/components/common/ProjectMark';
import TeamMark from '@/components/common/TeamMark';
import WorkspaceMark from '@/components/common/WorkspaceMark';
import type { HomeScopeOption } from '@/utils/homeScopeOptions';

// What tells the kinds of the scope apart: a workspace's tile, a team's initials, a project's key.
// `tile` draws the project's key as a tile too, so the marks of a stack line up.
export default function HomeScopeMark({
  option,
  small = false,
  tile = false,
  className,
}: {
  option: HomeScopeOption;
  small?: boolean;
  tile?: boolean;
  className?: string;
}) {
  if (option.kind === 'workspaceIds') {
    return (
      <WorkspaceMark
        name={option.label}
        color={option.color}
        image={option.image}
        className={cn(
          small ? 'size-4 rounded-[4px] text-[9px]' : 'size-5 rounded-[5px] text-[11px]',
          className,
        )}
      />
    );
  }
  if (option.kind === 'teamIds') {
    return (
      <TeamMark name={option.label} image={option.image} small={small} className={className} />
    );
  }
  if (tile) {
    return (
      <ProjectMark
        projectKey={option.projectKey ?? ''}
        className={cn('size-5 rounded-[5px] text-[8px]', className)}
      />
    );
  }
  return (
    <span
      dir="ltr"
      className={cn('shrink-0 font-mono text-[11px] text-muted-foreground', !small && 'min-w-7')}
    >
      {option.projectKey}
    </span>
  );
}
