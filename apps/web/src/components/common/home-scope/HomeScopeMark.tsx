import { cn } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import { workspaceInitial, workspaceTileStyle } from '@/components/layout/utils/workspaceTile';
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
      <span
        aria-hidden
        className={cn(
          'flex shrink-0 items-center justify-center bg-foreground font-semibold text-background',
          small ? 'size-4 rounded-[4px] text-[9px]' : 'size-5 rounded-[5px] text-[11px]',
          className,
        )}
        style={workspaceTileStyle(option.color)}
      >
        {workspaceInitial(option.label)}
      </span>
    );
  }
  if (option.kind === 'teamIds') {
    return (
      <Avatar
        name={option.label}
        aria-hidden
        className={cn(small && 'size-4 text-[8px]', className)}
      />
    );
  }
  if (tile) {
    return (
      <span
        aria-hidden
        dir="ltr"
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-muted font-mono text-[8px] font-medium text-foreground uppercase',
          className,
        )}
      >
        {option.projectKey?.slice(0, 2)}
      </span>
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
