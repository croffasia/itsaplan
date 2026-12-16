import { cn } from '@/lib/utils';
import MarkImage from '@/components/common/MarkImage';

// An agent's avatar, or its initial on a tile, wherever agents are listed to chat with: strong on
// the agent picked, muted in a list.
export default function AgentMark({
  name,
  image = null,
  strong = false,
  className,
}: {
  name: string;
  image?: string | null;
  strong?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-md text-[11px] font-semibold',
        strong ? 'size-6 bg-foreground text-background' : 'size-5.5 bg-muted',
        className,
      )}
    >
      {[...name.trim()][0]?.toUpperCase()}
      {image && <MarkImage image={image} />}
    </span>
  );
}
