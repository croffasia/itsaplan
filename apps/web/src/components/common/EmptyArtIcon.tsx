import type { LucideIcon } from 'lucide-react';

// An icon in an EmptyArt, centred on `cx` and `cy`.
export default function EmptyArtIcon({
  icon: Icon,
  cx,
  cy,
  size = 14,
  className = 'text-foreground',
}: {
  icon: LucideIcon;
  cx: number;
  cy: number;
  size?: number;
  className?: string;
}) {
  return (
    <Icon
      x={cx - size / 2}
      y={cy - size / 2}
      size={size}
      strokeWidth={1.35}
      absoluteStrokeWidth
      className={className}
    />
  );
}
