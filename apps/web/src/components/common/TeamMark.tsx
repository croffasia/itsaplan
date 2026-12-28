import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import Avatar from './Avatar';

// A team's mark wherever teams are listed: its avatar, or its initials on a colour taken from its
// name. A place that marks a team with `icon` keeps it until the team has an avatar.
export default function TeamMark({
  name,
  image = null,
  icon,
  small = false,
  className,
}: {
  name: string;
  image?: string | null;
  icon?: ReactNode;
  small?: boolean;
  className?: string;
}) {
  if (icon && !image) return icon;
  return (
    <Avatar
      name={name}
      image={image}
      aria-hidden
      className={cn(small && 'size-4 text-[8px]', className)}
    />
  );
}
