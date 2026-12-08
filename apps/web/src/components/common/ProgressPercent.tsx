import { progressPercent } from '@/utils/progress';
import { cn } from '@/lib/utils';
import ProgressRing from './ProgressRing';

// How much of a cycle is done as a ring and a percentage. Canceled issues leave the
// denominator, as in ProgressBar. Spans only, so it can sit in a button.
export default function ProgressPercent({
  progress,
  className,
}: {
  progress: { completed: number; canceled: number; total: number };
  className?: string;
}) {
  const percent = progressPercent(progress);
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums',
        className,
      )}
      title={`${progress.completed}/${progress.total - progress.canceled}`}
    >
      <ProgressRing percent={percent} />
      {percent}%
    </span>
  );
}
