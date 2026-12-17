import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import MarkImage from './MarkImage';
import { workspaceInitial, workspaceTileStyle } from '@/components/layout/utils/workspaceTile';

// A workspace's mark wherever workspaces are listed: its avatar, or its initial on its colour, or
// a lock while it is locked. The place it sits in sizes it. A place that marks a workspace with
// `icon` keeps it until the workspace has an avatar.
export default function WorkspaceMark({
  name,
  color,
  image = null,
  icon,
  locked = false,
  className,
}: {
  name: string;
  color: string | null;
  image?: string | null;
  icon?: ReactNode;
  locked?: boolean;
  className?: string;
}) {
  if (icon && !image) return icon;
  return (
    <span
      aria-hidden
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted font-semibold text-muted-foreground',
        className,
      )}
      style={workspaceTileStyle(color)}
    >
      {locked ? (
        <Lock className="size-[1.15em]" />
      ) : (
        <>
          {workspaceInitial(name)}
          {image && <MarkImage image={image} />}
        </>
      )}
    </span>
  );
}
