import { request } from '@/lib/api/core/client';
import type { MemberScope } from '@/lib/api/endpoints/customFields';

export const roles = ['responsible', 'owner', 'consulted', 'informed'] as const;
export type Responsibility = (typeof roles)[number];
export type MatrixConfig = Record<Responsibility, number | null> & {
  enabled: boolean;
  framework: 'RACI' | 'ROCI';
};
export type MatrixIssue = Record<Responsibility, string[]> & {
  id: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  status: string;
  parentId: number | null;
  initiative: { id: number; title: string } | null;
  unavailable: Responsibility[];
};
export interface MatrixProject {
  id: number;
  ref: string;
  name: string;
  canReadInitiatives: boolean;
  canConfigure: boolean;
  canEdit: boolean;
  config: MatrixConfig;
  fields: {
    id: number;
    name: string;
    fieldType: 'member' | 'multi_member';
    memberScope: MemberScope;
  }[];
  members: { id: string; name: string; isAgent: boolean }[];
  issues: MatrixIssue[];
}
export interface MatrixPage {
  projects: MatrixProject[];
  nextCursor: number | null;
}
export const getResponsibilities = (workspaceId: number, after: number | null) =>
  request<MatrixPage>(
    `/workspaces/${workspaceId}/responsibilities${after === null ? '' : '?after=' + after}`,
  );
export const saveResponsibilities = (ref: string, config: MatrixConfig, previous: MatrixConfig) =>
  request<MatrixConfig>(`/projects/${ref}/responsibilities`, {
    method: 'PUT',
    body: JSON.stringify({ ...config, previous }),
  });
