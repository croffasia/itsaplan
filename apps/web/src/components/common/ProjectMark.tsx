import { cn } from '@/lib/utils';

// A project's mark wherever projects are listed: the start of its key on a tile. The place it sits
// in sizes it.
export default function ProjectMark({
  projectKey,
  className,
}: {
  projectKey: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      dir="ltr"
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-muted font-mono text-[7px] font-medium text-foreground uppercase',
        className,
      )}
    >
      {projectKey.slice(0, 2)}
    </span>
  );
}
