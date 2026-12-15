import { cn } from '@/lib/utils';

// An agent's initial on a tile, wherever agents are listed to chat with: strong on the agent
// picked, muted in a list.
export default function AgentMark({
  name,
  strong = false,
  className,
}: {
  name: string;
  strong?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md text-[11px] font-semibold',
        strong ? 'size-6 bg-foreground text-background' : 'size-5.5 bg-muted',
        className,
      )}
    >
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  );
}
