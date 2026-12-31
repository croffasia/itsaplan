import { useQueryClient } from '@tanstack/react-query';
import type { IssueDetail, IssueFieldValueInput, IssuePatch } from '@/lib/api/endpoints/issues';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';

// The changes a property control makes to one issue of the project `projectRef`.
export function useIssueEdits(projectRef: string, issueId: number, issue: IssueDetail | null) {
  const qc = useQueryClient();
  const updateIssue = useUpdateIssue(projectRef);
  const setFieldValue = useSetFieldValue(projectRef);

  function patch(fields: IssuePatch) {
    updateIssue.mutate({ id: issueId, patch: fields });
  }

  function setField(fieldId: number, value: IssueFieldValueInput) {
    setFieldValue.mutate({ issueId, fieldId, value });
  }

  // The label picker stays open and each pick sends the whole list, so the list is kept
  // in the cache at once: the next pick builds on it before the issue is fetched again.
  // A fetch of the issue already in flight would answer with the older list, so it is
  // cancelled first. Only that one: the queries under its prefix keep loading.
  function toggleLabel(id: number) {
    const current = qc.getQueryData<IssueDetail>(qk.issue(issueId)) ?? issue;
    if (!current) return;
    const next = current.labelIds.includes(id)
      ? current.labelIds.filter((x) => x !== id)
      : [...current.labelIds, id];
    void qc.cancelQueries({ queryKey: qk.issue(issueId), exact: true });
    qc.setQueryData<IssueDetail>(qk.issue(issueId), (old) => old && { ...old, labelIds: next });
    patch({ labelIds: next });
  }

  return { patch, setField, toggleLabel };
}
