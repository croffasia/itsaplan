import { useState } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue, IssuePatch } from '@/lib/api/endpoints/issues';
import { addDays, toDateStr } from '@/utils/dates';
import { inlineSign } from '@/utils/inlineSign';
import { projectOfIssue } from '@/utils/mergedProjects';
import { useUpdateIssue } from '@/services/issues.service';
import { effSpan } from '../utils/timeline';

// Whether a bar drag moves the whole span or resizes one end.
type TimelineDragMode = 'move' | 'start' | 'end';

interface DragSession {
  startX: number;
  origStart: Date;
  origEnd: Date;
  curStart: Date;
  curEnd: Date;
  // Null until the pointer first moves, so that the first move always shows the bar
  // as grabbed.
  deltaDays: number | null;
}

// Pointer-drag state and handlers of one timeline bar. A bar drag only moves the
// issue in time — it shifts the whole span or resizes one end; a gesture with no
// change opens the issue. Moving an issue between sections and reordering it is
// the label column's drag (useIssueReorder).
// `preview` is the in-progress span. The bar owns it, so a drag renders that bar
// alone, and only when the pointer reaches another day.
export function useTimelineDrag({
  project,
  issue,
  dayW,
  onOpenIssue,
}: {
  project: ProjectDetail;
  issue: Issue;
  dayW: number;
  onOpenIssue: (id: number) => void;
}) {
  const updateIssue = useUpdateIssue(project.project.ref);
  const [preview, setPreview] = useState<{ start: Date; end: Date } | null>(null);

  function beginDrag(e: React.PointerEvent, mode: TimelineDragMode) {
    e.preventDefault();
    e.stopPropagation();
    const span = effSpan(issue);
    const sign = inlineSign(e.currentTarget);
    const session: DragSession = {
      startX: e.clientX,
      origStart: span.start,
      origEnd: span.end,
      curStart: span.start,
      curEnd: span.end,
      deltaDays: null,
    };

    const onMove = (ev: PointerEvent) => {
      const deltaDays = Math.round((sign * (ev.clientX - session.startX)) / dayW);
      if (deltaDays === session.deltaDays) return;
      session.deltaDays = deltaDays;
      let start = session.origStart;
      let end = session.origEnd;
      if (mode === 'move') {
        start = addDays(session.origStart, deltaDays);
        end = addDays(session.origEnd, deltaDays);
      } else if (mode === 'start') {
        start = addDays(session.origStart, deltaDays);
        if (start > end) start = end;
      } else {
        end = addDays(session.origEnd, deltaDays);
        if (end < start) end = start;
      }
      session.curStart = start;
      session.curEnd = end;
      setPreview({ start, end });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setPreview(null);

      // Nothing moved — treat the gesture as a click that opens the issue.
      if (!session.deltaDays) {
        onOpenIssue(issue.id);
        return;
      }
      const patch: IssuePatch = {};
      if (mode === 'move') {
        patch.startDate = toDateStr(session.curStart);
        patch.dueDate = toDateStr(session.curEnd);
      } else if (mode === 'start') {
        patch.startDate = toDateStr(session.curStart);
      } else {
        patch.dueDate = toDateStr(session.curEnd);
      }
      updateIssue.mutate({
        id: issue.id,
        patch,
        projectKey: projectOfIssue(project, issue.projectId).project.ref,
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  return { preview, beginDrag };
}
