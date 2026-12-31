import { request } from '@/lib/api/core/client';

export interface IssueType {
  id: number;
  projectId: number;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  position: number;
}

export const createIssueType = (
  projectKey: string,
  input: { name: string; icon?: string; color?: string; isDefault?: boolean },
) =>
  request<IssueType>(`/projects/${projectKey}/issue-types`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateIssueType = (
  projectKey: string,
  typeId: number,
  patch: { name?: string; color?: string; isDefault?: boolean },
) =>
  request<IssueType>(`/projects/${projectKey}/issue-types/${typeId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

// total includes the archived issues.
export interface IssueTypeIssueCount {
  total: number;
  archived: number;
}

export const getIssueTypeIssueCount = (projectKey: string, typeId: number) =>
  request<IssueTypeIssueCount>(`/projects/${projectKey}/issue-types/${typeId}/issue-count`);

export const deleteIssueType = (projectKey: string, typeId: number) =>
  request<void>(`/projects/${projectKey}/issue-types/${typeId}`, { method: 'DELETE' });
