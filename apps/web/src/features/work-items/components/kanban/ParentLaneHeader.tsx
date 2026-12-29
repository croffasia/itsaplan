import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight, Clock, Hash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AssigneeAvatar } from '@/components/common/IssueBadges';
import StateIcon from '@/components/common/StateIcon';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectOfIssue } from '@/utils/mergedProjects';
import { cn } from '@/lib/utils';
import { formatMinutes } from '@/utils/estimate';
import type { Maps } from '@/utils/project';
import { subtaskProgress } from '@/utils/subtasks';
import type { ParentLane } from '../../utils/parentLanes';

export default function ParentLaneHeader({
  lane,
  project,
  maps,
  onOpen,
  collapsed,
  onToggle,
  separate,
  children,
}: {
  lane: ParentLane;
  project: ProjectDetail;
  maps: Maps;
  onOpen: (id: number) => void;
  collapsed: boolean;
  onToggle: () => void;
  separate: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('workItems');
  const sub = useTranslations('issue.subtaskDisposal');
  const fields = useTranslations('issue.fields');
  const { parent, issues } = lane;
  const own = parent && projectOfIssue(project, parent.projectId).project;
  const column = parent && maps.columnById.get(parent.columnId);
  const assignee = parent?.assigneeUserId && maps.assigneeById.get(parent.assigneeUserId);
  const { done, total } = subtaskProgress(issues, maps.columnById);
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  const title = parent?.title ?? sub('tagNoParent');

  return (
    <div
      className={cn('px-4 py-1 text-sm', !separate && 'bg-group-row')}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="sticky start-4 flex h-6 w-fit max-w-[calc(100cqi-2rem)] items-center gap-2 text-xs text-muted-foreground">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={`${t(collapsed ? 'expand' : 'collapse')} ${title}`}
          onClick={onToggle}
          className="grid size-6 shrink-0 place-items-center rounded hover:bg-accent"
        >
          <Chevron className={cn('size-4', collapsed && 'rtl:rotate-180')} />
        </button>
        {parent ? (
          <>
            <button
              type="button"
              onClick={() => onOpen(parent.id)}
              title={title}
              className="flex min-w-0 items-center gap-2 text-start hover:underline"
            >
              <span dir="ltr" className="shrink-0 tabular-nums">
                {parent.identifier}
              </span>
              <span dir="auto" className="max-w-96 truncate text-sm font-medium text-foreground">
                {title}
              </span>
            </button>
            {column && (
              <span title={column.name} className="flex shrink-0 items-center gap-1">
                <StateIcon stateType={column.stateType} color={column.color} className="size-3.5" />
                <span dir="auto" className="hidden max-w-36 truncate md:block">
                  {column.name}
                </span>
              </span>
            )}
            {assignee && <AssigneeAvatar name={assignee.name} image={assignee.image} />}
            {own?.pointsEstimateEnabled && parent.estimatePoints != null && (
              <span
                title={fields('estimatePoints')}
                className="hidden shrink-0 items-center gap-0.5 md:flex"
              >
                <Hash className="size-3" />
                {parent.estimatePoints}
              </span>
            )}
            {own?.timeEstimateEnabled && parent.estimateMinutes != null && (
              <span
                title={fields('estimateTime')}
                className="hidden shrink-0 items-center gap-1 md:flex"
              >
                <Clock className="size-3" />
                {formatMinutes(parent.estimateMinutes)}
              </span>
            )}
            <span
              className="flex shrink-0 items-center gap-1.5 tabular-nums"
              title={t('subtasksDone', { done, total })}
            >
              <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted-foreground/20 md:block">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: total ? `${(100 * done) / total}%` : 0 }}
                />
              </span>
              <span dir="ltr">
                {done}/{total}
              </span>
            </span>
            {children}
          </>
        ) : (
          <button type="button" onClick={onToggle} className="flex items-center gap-2">
            <span className="text-sm font-medium text-foreground">{title}</span>
            {issues.length}
          </button>
        )}
      </div>
    </div>
  );
}
