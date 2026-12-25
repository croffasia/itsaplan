import { useDraggable } from '@dnd-kit/core';
import { Archive } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePermissions } from '@/hooks/usePermissions';
import { canOnIssue } from '@/utils/mergedProjects';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { DRAGGABLE_FOCUS } from '../../utils/dnd';

// A draggable chip inside a day cell. A click (no drag) opens the issue; a drag
// moves it to another day or the unscheduled panel.
export function CalendarDayChip({
  project,
  issue,
  color,
  onOpen,
}: {
  project: ProjectDetail;
  issue: Issue;
  color: string;
  onOpen: (id: number) => void;
}) {
  // Drag is disabled on phones, for an archived issue, and without work_items edit
  // (rescheduling an issue is an issue edit).
  const { can } = usePermissions();
  const t = useTranslations('common');
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: issue.id,
    disabled:
      useIsPhone() ||
      !!issue.archivedAt ||
      !can('work_items', 'edit') ||
      !canOnIssue(project, issue, 'edit'),
  });
  const done = project.columns.some(
    (column) => column.id === issue.columnId && column.stateType === 'completed',
  );
  return (
    <Tooltip>
      <IssueContextMenu project={project} issue={issue}>
        <TooltipTrigger asChild>
          <div
            ref={setNodeRef}
            {...attributes}
            {...listeners}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onOpen(issue.id);
            }}
            className={cn(
              'flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors hover:bg-accent',
              DRAGGABLE_FOCUS,
              isDragging && 'opacity-40',
            )}
          >
            <span
              className="inline-block size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span
              dir="auto"
              className={cn('truncate', done ? 'text-muted-foreground' : 'text-foreground')}
            >
              {issue.title}
            </span>
            {/* A month cell has no room for the badge. */}
            {issue.archivedAt && (
              <Archive
                aria-label={t('archived')}
                className="size-3 shrink-0 text-muted-foreground"
              />
            )}
          </div>
        </TooltipTrigger>
      </IssueContextMenu>
      <TooltipContent>{`${issue.identifier} ${issue.title}`}</TooltipContent>
    </Tooltip>
  );
}
