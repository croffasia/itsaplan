import { useRef } from 'react';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WeekStart } from '@/utils/viewSettings';
import { dropDay } from '../utils/calendar';
import { draggedIds } from '../utils/dnd';
import type { useCalendarSchedule } from './useCalendarSchedule';

// A drag carries the grabbed card, or the whole selection of unscheduled cards
// when the grabbed one is part of it. A drop gives each issue the day it lands on.
export function useCalendarDrop({
  project,
  schedule,
  weekStart,
}: {
  project: ProjectDetail;
  schedule: ReturnType<typeof useCalendarSchedule>;
  weekStart: WeekStart;
}) {
  // Kept from the start of the drag, for the reason given in useBoardDnd.
  const carried = useRef<number[]>([]);

  const onDragStart = ({ active }: DragStartEvent) => {
    carried.current = draggedIds(active);
  };
  const onDragEnd = ({ over }: DragEndEvent) => {
    if (!over) return;
    for (const id of carried.current) {
      const issue = project.issues.find((i) => i.id === id);
      if (!issue) continue;
      const current = schedule.dayOf(issue);
      const day = dropDay(over.id, current, weekStart);
      // An issue already on that day is left alone, so a drop back onto its own
      // place writes nothing.
      if (day !== undefined && day !== current) schedule.reschedule(issue, day);
    }
  };

  return { onDragStart, onDragEnd };
}
