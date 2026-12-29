import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { useTranslations } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { projectOfIssue } from '@/utils/mergedProjects';
import { viewerCan } from '@/utils/permissions';
import type { WorkItemsViewProps } from '@/utils/project';
import { HeaderIconButton } from '../shared/HeaderIconButton';

export default function ParentLaneAdd({
  project,
  parent,
  readOnly,
  newIssueDefaults,
  onAddIssue,
}: Pick<WorkItemsViewProps, 'project' | 'readOnly' | 'newIssueDefaults' | 'onAddIssue'> & {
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
  const { cycleId = parent.cycle?.id } = newIssueDefaults;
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
