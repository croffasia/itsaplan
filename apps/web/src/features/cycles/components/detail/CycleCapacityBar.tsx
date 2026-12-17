import { cn } from '@/lib/utils';

// How much is planned against the usual: the bar fills to the planned amount, turns
// amber past the usual, and a tick marks the usual. With no usual it is the fill alone.
export default function CycleCapacityBar({
  value,
  usual,
  className,
}: {
  value: number;
  usual: number | null;
  className?: string;
}) {
  const scale = Math.max(value, usual ?? 0) || 1;
  const over = usual != null && value > usual;
  return (
    <span className={cn('relative block h-1.5 rounded-full bg-muted', className)}>
      <span
        className={cn(
          'absolute inset-y-0 start-0 rounded-full',
          over ? 'bg-warning' : 'bg-foreground/70',
        )}
        style={{ width: `${(value / scale) * 100}%` }}
      />
      {usual != null && usual > 0 && (
        <span
          className="absolute -top-[3px] h-3 w-0.5 rounded-full bg-foreground"
          style={{ insetInlineStart: `calc(${(usual / scale) * 100}% - 1px)` }}
        />
      )}
    </span>
  );
}
