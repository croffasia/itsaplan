import type { IssueDetail, IssueFieldValueInput, IssuePatch } from '@/lib/api/endpoints/issues';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';

// The changes a property control makes to one issue of the project `projectRef`.
export function useIssueEdits(projectRef: string, issueId: number, issue: IssueDetail | null) {
  const updateIssue = useUpdateIssue(projectRef);
  const setFieldValue = useSetFieldValue(projectRef);

  function patch(fields: IssuePatch) {
    updateIssue.mutate({ id: issueId, patch: fields });
  }

  function setField(fieldId: number, value: IssueFieldValueInput) {
    setFieldValue.mutate({ issueId, fieldId, value });
  }

  function toggleLabel(id: number) {
    if (!issue) return;
    const next = issue.labelIds.includes(id)
      ? issue.labelIds.filter((x) => x !== id)
      : [...issue.labelIds, id];
    patch({ labelIds: next });
  }

  return { patch, setField, toggleLabel };
}
