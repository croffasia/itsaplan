import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { columnOfStateType, type GroupAssign } from '@/utils/project';
import { memberFieldValue } from '@/utils/memberFields';
import { byKey } from '@/utils/messageKey';
import { dropMoveTarget, localDrop, projectOfIssue } from '@/utils/mergedProjects';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import { useMoveToProject } from '../context/useMoveToProject';

// Applies what a drop into a group assigns, shared by the boards and the row
// layouts: the built-in fields and the new position in one patch, then a write per
// member custom field the grouping levels name. A field the issue already holds is
// left alone — rewriting the same value would log another activity entry and start
// another run of an agent that reacts to the field. On a board the drop is written to the
// issue's own project (see localDrop). A column or group of another project asks to move
// the issue there; what no move can reach is refused with a message. A state type group
// names no column, so the issue takes the one of its own project (see columnOfStateType).
export function useApplyAssign(project: ProjectDetail) {
  const t = useTranslations('workItems.boardDrop');
  const stateTypeLabel = byKey(useTranslations('display.stateTypes'));
  const updateIssue = useUpdateIssue(project.project.ref);
  const setFieldValue = useSetFieldValue(project.project.ref);
  const move = useMoveToProject();

  return function applyAssign(issueId: number, group: GroupAssign | null, position: number) {
    const issue = project.issues.find((i) => i.id === issueId);
    const own = project.merged && issue ? projectOfIssue(project, issue.projectId) : project;
    // Asks to move the issue to the board project that takes a drop its own project cannot.
    const requestMove = (to: GroupAssign): boolean => {
      if (!move || !issue) return false;
      const target = dropMoveTarget(project, own, to, move.projects);
      if (target) move.request({ own, issue, ...target });
      return target != null;
    };
    let assign = group;
    if (assign?.stateType != null && assign.patch.columnId == null && issue) {
      const columnId = columnOfStateType(own.columns, issue.columnId, assign.stateType);
      if (columnId == null) {
        if (!requestMove(assign)) {
          const name = stateTypeLabel(assign.stateType);
          toast.info(t('noColumn', { project: own.project.name, name }));
        }
        return;
      }
      assign = { ...assign, patch: { ...assign.patch, columnId } };
    }
    let patch = assign?.patch;
    if (project.merged && issue && assign) {
      const drop = localDrop(project, own, assign);
      if ('refused' in drop) {
        if (!requestMove(assign)) {
          const { reason, name } = drop.refused;
          toast.info(t(reason, { project: own.project.name, name }));
        }
        return;
      }
      patch = drop.patch;
    }
    updateIssue.mutate({
      id: issueId,
      patch: { ...patch, position },
      projectKey: own.project.ref,
    });
    for (const { fieldId, userId } of assign?.fields ?? []) {
      if (issue && memberFieldValue(issue, fieldId) === userId) continue;
      setFieldValue.mutate({ issueId, fieldId, value: { value: userId } });
    }
  };
}
