import { cn } from '@/lib/utils';
import Avatar from './Avatar';

// A team's mark wherever teams are listed: its initials on a colour taken from its name.
export default function TeamMark({
  name,
  small = false,
  className,
}: {
  name: string;
  small?: boolean;
  className?: string;
}) {
  return <Avatar name={name} aria-hidden className={cn(small && 'size-4 text-[8px]', className)} />;
}
