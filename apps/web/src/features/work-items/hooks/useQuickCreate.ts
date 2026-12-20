import { useContext } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { ShellCtx } from '@/context/shellContext';
import { newIssueInput, type NewIssueDefaults } from '@/utils/project';
import { createTargets, localDefaults } from '@/utils/mergedProjects';
import { useCreateIssue, useSetFieldValue } from '@/services/issues.service';
import { useMoveToProject } from '../context/useMoveToProject';
import { quickAddTarget, readQuickAddProject } from '../utils/quickAddProject';

// Creates an issue from defaults without the dialog. Member custom fields are not
// part of the create request, so they are set once the issue exists. On a board the issue
// goes to the project its group names, or to the one the quick add shows (see
// useQuickAddProject). When no project of the board takes these defaults the dialog opens
// instead, to ask for the project, and the result is null.
export function useQuickCreate(project: ProjectDetail) {
  const { data: session } = useSession();
  const shell = useContext(ShellCtx);
  const reachable = useMoveToProject()?.projects;
  const createIssue = useCreateIssue();
  const setFieldValue = useSetFieldValue(project.project.ref);

  return async function quickCreate(defaults: NewIssueDefaults) {
    let target = project;
    let input = defaults;
    if (project.merged) {
      const own = quickAddTarget(
        createTargets(project, defaults, reachable),
        readQuickAddProject(project.project.id),
      );
      if (!own) {
        shell?.onAddIssue(defaults);
        return null;
      }
      target = own;
      input = localDefaults(project, target, defaults);
    }
    const created = await createIssue.mutateAsync({
      projectKey: target.project.ref,
      input: newIssueInput(target, input, session?.user.id ?? null),
    });
    for (const { fieldId, userId } of defaults.fieldValues ?? []) {
      setFieldValue.mutate({ issueId: created.id, fieldId, value: { value: userId } });
    }
    return created;
  };
}
