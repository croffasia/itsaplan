import { useState } from 'react';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import type { Issue } from '@/lib/api/endpoints/issues';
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
  const [active, setActive] = useState<{ id: number; count: number } | null>(null);
  const find = (id: number): Issue | null => project.issues.find((i) => i.id === id) ?? null;

  function onDragEnd(e: DragEndEvent) {
    setActive(null);
    const { over } = e;
    if (!over) return;
    for (const id of draggedIds(e.active)) {
      const issue = find(id);
      if (!issue) continue;
      const current = schedule.dayOf(issue);
      const day = dropDay(over.id, current, weekStart);
      // An issue already on that day is left alone, so a drop back onto its own
      // place writes nothing.
      if (day !== undefined && day !== current) schedule.reschedule(issue, day);
    }
  }

  return {
    activeIssue: active ? find(active.id) : null,
    activeCount: active?.count ?? 0,
    onDragStart: (e: DragStartEvent) =>
      setActive({ id: Number(e.active.id), count: draggedIds(e.active).length }),
    onDragCancel: () => setActive(null),
    onDragEnd,
  };
}
