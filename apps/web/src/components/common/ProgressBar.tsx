import { progressPercent } from '@/utils/progress';
import { cn } from '@/lib/utils';

// Issue progress as a thin bar plus a "completed/total" count. Canceled issues are
// excluded from the denominator so the bar reflects deliverable work. Shared by the
// groupings that track it: initiatives and cycles. The bar is a fixed width so it
// lines up down a list column; `wide` spreads it over whatever room it is given.
// `pace` (0 to 1) marks where the bar should be by now. Spans only, so it can sit in a
// button.
export default function ProgressBar({
  progress,
  wide,
  pace,
  barClassName,
}: {
  progress: { completed: number; canceled: number; total: number };
  wide?: boolean;
  pace?: number;
  barClassName?: string;
}) {
  return (
    <span className={cn('flex items-center gap-2', wide && 'w-full')}>
      <span className={cn('relative block', wide ? 'flex-1' : 'w-16', barClassName)}>
        <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-foreground/70"
            style={{ width: `${progressPercent(progress)}%` }}
          />
        </span>
        {pace != null && (
          <span
            className="absolute -top-[3px] h-3 w-0.5 rounded-full bg-foreground"
            style={{ insetInlineStart: `${pace * 100}%` }}
          />
        )}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {progress.completed}/{progress.total - progress.canceled}
      </span>
    </span>
  );
}
