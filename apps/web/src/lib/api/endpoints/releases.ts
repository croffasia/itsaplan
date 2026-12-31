import { request } from '@/lib/api/core/client';

export const releaseStages = ['planning', 'qa', 'ready', 'rolling_out', 'released'] as const;
export type ReleaseStage = (typeof releaseStages)[number];

export interface ReleaseFields {
  name: string;
  targetDate: string | null;
  leadUserId: string | null;
}

export interface Release extends ReleaseFields {
  id: number;
  stage: ReleaseStage;
  version: number;
}

export interface TeamReleases {
  canManage: boolean;
  members: { id: string; name: string }[];
  releases: Release[];
}

export interface ReleaseIssue {
  id: number;
  identifier: string;
  title: string;
  projectId: number;
  projectName: string;
  projectRef: string;
  status: string;
  done: boolean;
  canceled: boolean;
  cycleId: number | null;
  cycleName: string | null;
  components: string[];
}

export interface ReleaseStepFields {
  title: string;
  ownerUserId: string | null;
  dueDate: string | null;
  requiredBefore: ReleaseStage | null;
}

export interface ReleaseDetail extends Release {
  boardRevs: Record<string, string>;
  issues: ReleaseIssue[];
  steps: (ReleaseStepFields & { id: number; done: boolean })[];
  changes: {
    issueId: number;
    identifier: string;
    action: 'add' | 'remove';
    reason: string;
    createdAt: string;
  }[];
}

export type ReleaseChange =
  | ({ action: 'edit' } & ReleaseFields)
  | { action: 'stage'; stage: ReleaseStage }
  | { action: 'add'; issueId: number; components: string[]; reason?: string }
  | { action: 'remove'; issueId: number; reason?: string }
  | ({ action: 'step' } & ReleaseStepFields)
  | { action: 'check'; stepId: number; done: boolean }
  | { action: 'deleteStep'; stepId: number };

const path = (teamId: number) => `/teams/${teamId}/releases`;

export const listReleases = (teamId: number) => request<TeamReleases>(path(teamId));

export const getRelease = (teamId: number, id: number) =>
  request<ReleaseDetail>(`${path(teamId)}/${id}`);

export const releaseCandidates = (teamId: number, releaseId: number, q: string) =>
  request<ReleaseIssue[]>(
    `${path(teamId)}/candidates?${new URLSearchParams({ releaseId: String(releaseId), q })}`,
  );

export const createRelease = (teamId: number, fields: ReleaseFields & { templateId?: number }) =>
  request<Release>(path(teamId), { method: 'POST', body: JSON.stringify(fields) });

export const changeRelease = (
  teamId: number,
  id: number,
  patch: ReleaseChange & { version: number },
) => request<Release>(`${path(teamId)}/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
