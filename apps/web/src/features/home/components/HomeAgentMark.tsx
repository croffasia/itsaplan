import { cn } from '@/lib/utils';

// An agent's initial on a tile: strong on the agent picked, muted in the list.
export default function HomeAgentMark({
  name,
  strong = false,
}: {
  name: string;
  strong?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md text-[11px] font-semibold',
        strong ? 'size-6 bg-foreground text-background' : 'size-5.5 bg-muted',
      )}
    >
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  );
}
