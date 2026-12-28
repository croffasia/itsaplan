import { Bot, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import MarkImage from '@/components/common/MarkImage';

// An agent in a menu or a line of text: its avatar in the place and size of `icon`, or the icon.
// Without a size in `className` the icon takes the size its container gives an svg.
export default function AgentIcon({
  image = null,
  icon: Icon = Bot,
  className,
}: {
  image?: string | null;
  icon?: LucideIcon;
  className?: string;
}) {
  if (!image) return <Icon aria-hidden className={className} />;
  return (
    <span
      aria-hidden
      className={cn('relative inline-block size-4 shrink-0 overflow-hidden rounded-sm', className)}
    >
      <Icon className="size-full" />
      <MarkImage image={image} />
    </span>
  );
}
