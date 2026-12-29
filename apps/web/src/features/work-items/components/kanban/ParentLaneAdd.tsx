import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { matchesFilterSet, requiredConditions } from '@/utils/filters';
import { projectOfIssue } from '@/utils/mergedProjects';
import { viewerCan } from '@/utils/permissions';
import { defaultsFromFilters, type WorkItemsViewProps } from '@/utils/project';
import { HeaderIconButton } from '../shared/HeaderIconButton';

export default function ParentLaneAdd({
  project,
  filters,
  parent,
  readOnly,
  newIssueDefaults,
  onAddIssue,
}: Pick<
  WorkItemsViewProps,
  'project' | 'filters' | 'readOnly' | 'newIssueDefaults' | 'onAddIssue'
> & {
  parent: BoardIssue;
}) {
  const t = useTranslations('issue.create');
  const own = projectOfIssue(project, parent.projectId);
  if (
    readOnly ||
    own.project.id !== parent.projectId ||
    !own.project.subtasksEnabled ||
    !viewerCan(own, 'work_items', 'create')
  )
    return null;

  // The lane can show a parent outside the sprint being planned.
  // Several teams can have an active cycle, but only one may fit this project.
  let { cycleId } =
    project.merged && newIssueDefaults.cycleId === undefined
      ? defaultsFromFilters(filters, { cycles: own.plannedCycles, initiatives: [] })
      : newIssueDefaults;
  if (cycleId === undefined && parent.cycle) {
    const conditions = requiredConditions(filters).filter((c) => c.field === 'cycle');
    if (matchesFilterSet(parent, { conditions }, own)) cycleId = parent.cycle.id;
  }
  if (newIssueDefaults.cycleId != null && !own.plannedCycles.some((c) => c.id === cycleId))
    return null;

  return (
    <HeaderIconButton
      icon={PlusIcon}
      label={t('subtaskTitle', { issue: parent.identifier })}
      onClick={() => onAddIssue({ projectId: parent.projectId, parentId: parent.id, cycleId })}
    />
  );
}
