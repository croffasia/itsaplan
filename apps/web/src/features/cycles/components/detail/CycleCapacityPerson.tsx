import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import CycleCapacityBar from './CycleCapacityBar';

// One person of the Workload popover: who, their bar, and what they hold against what
// they usually finish.
export default function CycleCapacityPerson({
  icon,
  name,
  value,
  usual,
  text,
  muted,
}: {
  icon: ReactNode;
  name: string;
  value: number;
  usual: number | null;
  text: (value: number) => string;
  muted?: boolean;
}) {
  const over = usual != null && value > usual;
  return (
    <div className="grid h-9 grid-cols-[minmax(0,1fr)_4.5rem_5.25rem] items-center gap-3 px-2">
      <span className={cn('flex min-w-0 items-center gap-2', muted && 'text-muted-foreground')}>
        {icon}
        <span className="truncate">{name}</span>
      </span>
      <CycleCapacityBar value={value} usual={usual} />
      <span
        dir="ltr"
        className={cn(
          'text-end text-xs tabular-nums',
          over ? 'text-warning' : 'text-muted-foreground',
        )}
      >
        {usual == null ? text(value) : `${text(value)} / ~${text(usual)}`}
      </span>
    </div>
  );
}
