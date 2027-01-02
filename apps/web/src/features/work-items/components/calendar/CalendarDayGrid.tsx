import { isSameDay } from 'date-fns';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { dayOfMonth, toDateStr } from '@/utils/dates';
import { CalendarDayColumn } from './CalendarDayColumn';
import type { QuickAddDraft } from '../../utils/quickAddProject';

export function CalendarDayGrid({
  project,
  days,
  today,
  weekdayNames,
  byDay,
  dot,
  onOpen,
  onQuickAdd,
}: {
  project: ProjectDetail;
  days: Date[];
  today: Date;
  // Sunday first.
  weekdayNames: string[];
  byDay: Map<string, Issue[]>;
  dot: (issue: Issue) => string;
  onOpen: (id: number) => void;
  onQuickAdd?: (day: string, draft: QuickAddDraft) => Promise<void>;
}) {
  return (
    <div
      className="grid min-h-0 flex-1 grid-rows-1 overflow-x-auto"
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(7rem, 1fr))` }}
    >
      {days.map((day) => {
        const key = toDateStr(day);
        return (
          <CalendarDayColumn
            key={key}
            project={project}
            dateKey={key}
            weekday={weekdayNames[day.getDay()]}
            dayNumber={dayOfMonth(day)}
            isToday={isSameDay(day, today)}
            issues={byDay.get(key) ?? []}
            dot={dot}
            onOpen={onOpen}
            onQuickAdd={onQuickAdd}
          />
        );
      })}
    </div>
  );
}
