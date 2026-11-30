import { useContext } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { ShellCtx } from '@/context/shellContext';
import { newIssueInput, type NewIssueDefaults } from '@/utils/project';
import { localDefaults } from '@/utils/mergedProjects';
import { viewerCan } from '@/utils/permissions';
import { useCreateIssue, useSetFieldValue } from '@/services/issues.service';

// Creates an issue from defaults without the dialog. Member custom fields are not
// part of the create request, so they are set once the issue exists. On the All
// projects board the issue goes to the project its group names. Without one, or in a
// project where the person may not create, the dialog opens instead, to ask for the
// project, and the result is null.
export function useQuickCreate(project: ProjectDetail) {
  const { data: session } = useSession();
  const shell = useContext(ShellCtx);
  const createIssue = useCreateIssue();
  const setFieldValue = useSetFieldValue(project.project.ref);

  return async function quickCreate(defaults: NewIssueDefaults) {
    let target = project;
    let input = defaults;
    if (project.merged) {
      const own = project.merged.projects.find((p) => p.project.id === defaults.projectId);
      if (!own || !viewerCan(own, 'work_items', 'create')) {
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
