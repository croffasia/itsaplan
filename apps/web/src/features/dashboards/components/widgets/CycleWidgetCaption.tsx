import type { Cycle } from '@/lib/api/endpoints/cycles';
import { formatShortDate } from '@/utils/dates';

// The caption of a widget that shows a cycle: its name and dates, after `lead` when the
// widget has a caption of its own.
export default function CycleWidgetCaption({ cycle, lead }: { cycle: Cycle; lead?: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      {lead && `${lead} · `}
      <span dir="auto">{cycle.name}</span> · {formatShortDate(cycle.startDate)} –{' '}
      {formatShortDate(cycle.endDate)}
    </p>
  );
}
