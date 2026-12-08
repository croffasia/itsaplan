import type { DayCount } from './useWorkspaceDashboard';

// One bar per day, scaled to the busiest day. `format` writes a day's value in its title.
export default function DashboardBars({
  days,
  format,
}: {
  days: DayCount[];
  format: (count: number) => string;
}) {
  const max = Math.max(1, ...days.map((entry) => entry.count));
  return (
    <div dir="ltr" className="flex h-22 items-end gap-[3px] border-b border-border/60">
      {days.map((entry) => (
        <div
          key={entry.day}
          title={`${entry.day}: ${format(entry.count)}`}
          className="flex-1 rounded-sm bg-primary/70"
          style={{ height: `${Math.max(2, (entry.count / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}
