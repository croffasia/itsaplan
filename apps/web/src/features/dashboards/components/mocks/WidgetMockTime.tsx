import { Skeleton } from '@/components/ui/skeleton';
import { formatMinutes } from '@/utils/estimate';
import { mockWeeks } from '../../utils/widgetMocks';
import WidgetMockSparkline from './WidgetMockSparkline';

// Each person: the width of their name and the minutes they log in a usual week.
const PEOPLE = [
  { name: '55%', weekly: 1500 },
  { name: '40%', weekly: 1320 },
  { name: '65%', weekly: 1080 },
  { name: '45%', weekly: 900 },
  { name: '60%', weekly: 600 },
  { name: '35%', weekly: 420 },
];

// The time logged widget with sample people.
export default function WidgetMockTime() {
  return (
    <div className="-mx-2 flex flex-col">
      {PEOPLE.map((person, i) => {
        // Whole half hours, as time is usually logged.
        const weeks = mockWeeks(person.weekly / 30, i + 7).map((halves) => halves * 30);
        return (
          <div
            key={person.name}
            className="grid h-8 grid-cols-[minmax(0,1fr)_auto_4.5rem] items-center gap-3 px-2 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Skeleton className="size-5 shrink-0 rounded-full" />
              <Skeleton className="h-3" style={{ width: person.name }} />
            </span>
            <WidgetMockSparkline counts={weeks} />
            <span className="text-end tabular-nums">
              {formatMinutes(weeks.reduce((sum, value) => sum + value, 0))}
            </span>
          </div>
        );
      })}
    </div>
  );
}
