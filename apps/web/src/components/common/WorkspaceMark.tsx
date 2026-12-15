import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { workspaceInitial, workspaceTileStyle } from '@/components/layout/utils/workspaceTile';

// A workspace's mark wherever workspaces are listed: its initial on its colour, or a lock while it
// is locked. The place it sits in sizes it.
export default function WorkspaceMark({
  name,
  color,
  locked = false,
  className,
}: {
  name: string;
  color: string | null;
  locked?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md bg-muted font-semibold text-muted-foreground',
        className,
      )}
      style={workspaceTileStyle(color)}
    >
      {locked ? <Lock className="size-[1.15em]" /> : workspaceInitial(name)}
    </span>
  );
}
