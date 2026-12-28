import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { newIssueInput, type NewIssueDefaults } from '@/utils/project';
import { createTargets, localDefaults } from '@/utils/mergedProjects';
import { useCreateIssue, useSetFieldValue } from '@/services/issues.service';
import { useMoveToProject } from '../context/useMoveToProject';

// Creates an issue from defaults without the dialog. Member custom fields are not
// part of the create request, so they are set once the issue exists. On a board the issue
// goes to the project its group names, or to the one the quick add shows (see
// useQuickAddProject). If the defaults do not identify one eligible project, the dialog
// asks for a project and the result is null.
export function useQuickCreate(
  project: ProjectDetail,
  onAddIssue: (defaults: NewIssueDefaults) => void,
) {
  const { data: session } = useSession();
  const reachable = useMoveToProject()?.projects;
  const createIssue = useCreateIssue();
  const setFieldValue = useSetFieldValue(project.project.ref);

  return async function quickCreate(defaults: NewIssueDefaults) {
    let target = project;
    let input = defaults;
    if (project.merged) {
      // The input sends the project it showed. A different tab can change the saved pick.
      const targets = createTargets(project, defaults, reachable);
      if (targets.length !== 1) {
        onAddIssue(defaults);
        return null;
      }
      target = targets[0];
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
