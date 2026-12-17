import { Bot, LoaderCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import MarkImage from '@/components/common/MarkImage';

// An agent's mark: its avatar, or `icon` on a tile. It sits next to its answer, larger in a list,
// where it turns while the agent is answering.
export default function AgentTile({
  size = 'sm',
  image = null,
  icon = Bot,
  working = false,
  className,
}: {
  size?: 'sm' | 'lg';
  image?: string | null;
  icon?: LucideIcon;
  working?: boolean;
  className?: string;
}) {
  const Icon = working ? LoaderCircle : icon;
  return (
    <span
      aria-hidden
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden bg-muted text-foreground',
        size === 'lg' ? 'size-8 rounded-lg' : 'size-5 rounded-md',
        className,
      )}
    >
      <Icon
        className={cn(
          size === 'lg' ? 'size-4' : 'size-3',
          working && 'animate-spin motion-reduce:animate-none',
        )}
      />
      {image && !working && <MarkImage image={image} />}
    </span>
  );
}
