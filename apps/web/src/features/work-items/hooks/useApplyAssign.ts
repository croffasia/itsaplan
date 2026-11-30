import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { GroupAssign } from '@/utils/project';
import { memberFieldValue } from '@/utils/memberFields';
import { localDrop, projectOfIssue, type DropRefusal } from '@/utils/mergedProjects';
import { openProjectMove } from '@/hooks/useProjectMove';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';

// Applies what a drop into a group assigns, shared by the boards and the row
// layouts: the built-in fields and the new position in one patch, then a write per
// member custom field the grouping levels name. A field the issue already holds is
// left alone — rewriting the same value would log another activity entry and start
// another run of an agent that reacts to the field. On the All projects board the
// drop is written to the issue's own project (see localDrop).
export function useApplyAssign(project: ProjectDetail) {
  const t = useTranslations('workItems.mergedDrop');
  const stateType = useTranslations('display.stateTypes');
  const updateIssue = useUpdateIssue(project.project.ref);
  const setFieldValue = useSetFieldValue(project.project.ref);

  const refusal = (refused: DropRefusal, own: ProjectDetail) => {
    const name = own.project.name;
    if (refused.reason === 'otherTeam') return t('otherTeam');
    if (refused.reason === 'noMove') return t('noMove', { project: name });
    if (refused.reason === 'noStateType')
      return t('noColumn', { project: name, name: stateType(refused.stateType) });
    return t(refused.reason, { project: name, name: refused.name });
  };

  return function applyAssign(issueId: number, assign: GroupAssign | null, position: number) {
    const issue = project.issues.find((i) => i.id === issueId);
    let patch = assign?.patch;
    let projectKey = project.project.ref;
    if (project.merged && issue) {
      const own = projectOfIssue(project, issue.projectId);
      projectKey = own.project.ref;
      if (assign) {
        const drop = localDrop(project, own, assign);
        if ('move' in drop) {
          openProjectMove({ project: own, issue, ...drop.move });
          return;
        }
        if ('refused' in drop) {
          toast.info(refusal(drop.refused, own));
          return;
        }
        patch = drop.patch;
      }
    }
    updateIssue.mutate({ id: issueId, patch: { ...patch, position }, projectKey });
    for (const { fieldId, userId } of assign?.fields ?? []) {
      if (issue && memberFieldValue(issue, fieldId) === userId) continue;
      setFieldValue.mutate({ issueId, fieldId, value: { value: userId } });
    }
  };
}
