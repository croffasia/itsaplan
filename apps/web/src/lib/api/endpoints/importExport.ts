import { request } from '@/lib/api/core/client';

// Import jobs bring issues in from a Plane instance, a Linear workspace or a Trello
// board (mirrors apps/api modules/import-export/service.ts, linear.ts and trello.ts).
// Creating one stores an encrypted credential and leaves the job 'pending' for the
// worker to drive through its phases.

export type ImportJobPhase = 'discover' | 'create' | 'link' | 'rewrite' | 'attachments' | 'done';
export type ImportJobStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed';
export type ImportEntityType =
  | 'issue'
  | 'comment'
  | 'label'
  | 'state'
  | 'cycle'
  | 'attachment'
  | 'checklist'
  | 'custom_field'
  | 'issue_type'
  | 'initiative'
  | 'worklog';

export interface ImportEntityCount {
  discovered: number;
  created: number;
}

export interface ImportJob {
  id: number;
  projectId: number;
  source: string;
  // The board, team or project the job reads; null until the job starts reading.
  sourceProject: { name: string; url: string | null } | null;
  phase: ImportJobPhase;
  status: ImportJobStatus;
  counts: Record<ImportEntityType, ImportEntityCount>;
  // How many lines of each level the job's log holds.
  log: { lines: number; warnings: number; errors: number };
  lastError: string | null;
  nextAttemptAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlaneProjectOption {
  id: string;
  name: string;
  identifier: string;
}

export type StateCategory = 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled';
export type UnmatchedUserPolicy = 'unassigned' | 'skip';

export interface PlaneStateOption {
  id: string;
  name: string;
  category: StateCategory;
}

export interface PlaneConnectionInput {
  baseUrl: string;
  workspaceSlug: string;
  apiToken: string;
}

export interface LinearProjectOption {
  id: string;
  name: string;
}

export interface LinearTeamOption {
  id: string;
  key: string;
  name: string;
  projects: LinearProjectOption[];
}

export interface LinearConnectionInput {
  apiToken: string;
}

export interface TrelloConnectionInput {
  apiKey: string;
  apiToken: string;
}

export interface TrelloBoardOption {
  id: string;
  name: string;
  closed: boolean;
}

export interface TrelloMemberOption {
  id: string;
  fullName: string;
  username: string;
}

export type TrelloArchivedCards = 'archive' | 'skip';

export interface ImportJobChoices {
  unmatchedUserPolicy?: UnmatchedUserPolicy;
  stateOverrides?: Record<string, StateCategory>;
}

export interface PlaneImportJobFields extends PlaneConnectionInput {
  source: 'plane';
  planeProjectId: string;
  planeProjectKey: string;
}

export interface LinearImportJobFields extends LinearConnectionInput {
  source: 'linear';
  teamId: string;
  teamKey: string;
  projectFilter: 'all' | 'project' | 'none';
  projectId?: string;
}

export interface TrelloImportJobFields extends TrelloConnectionInput {
  source: 'trello';
  boardId: string;
  archivedCards: TrelloArchivedCards;
  // Trello member id -> the user id of the project member it is matched with.
  memberMap?: Record<string, string>;
}

export type CreateImportJobInput = ImportJobChoices &
  (PlaneImportJobFields | LinearImportJobFields | TrelloImportJobFields);

export const testPlaneConnection = (projectKey: string, input: PlaneConnectionInput) =>
  request<{ projects: PlaneProjectOption[] }>(
    `/projects/${projectKey}/import-jobs/test-connection`,
    { method: 'POST', body: JSON.stringify(input) },
  );

export const testPlaneStatesPreview = (
  projectKey: string,
  input: PlaneConnectionInput & { planeProjectId: string },
) =>
  request<{ states: PlaneStateOption[] }>(`/projects/${projectKey}/import-jobs/plane-preview`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const testLinearConnection = (projectKey: string, input: LinearConnectionInput) =>
  request<{ teams: LinearTeamOption[] }>(
    `/projects/${projectKey}/import-jobs/linear-test-connection`,
    { method: 'POST', body: JSON.stringify(input) },
  );

export const testLinearStatesPreview = (
  projectKey: string,
  input: LinearConnectionInput & { teamId: string },
) =>
  request<{ states: PlaneStateOption[] }>(`/projects/${projectKey}/import-jobs/linear-preview`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const testTrelloConnection = (projectKey: string, input: TrelloConnectionInput) =>
  request<{ boards: TrelloBoardOption[] }>(
    `/projects/${projectKey}/import-jobs/trello-test-connection`,
    { method: 'POST', body: JSON.stringify(input) },
  );

export const previewTrelloBoard = (
  projectKey: string,
  input: TrelloConnectionInput & { boardId: string },
) =>
  request<{ states: PlaneStateOption[]; members: TrelloMemberOption[] }>(
    `/projects/${projectKey}/import-jobs/trello-preview`,
    { method: 'POST', body: JSON.stringify(input) },
  );

export const createImportJob = (projectKey: string, input: CreateImportJobInput) =>
  request<ImportJob>(`/projects/${projectKey}/import-jobs`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const listImportJobs = (projectKey: string) =>
  request<ImportJob[]>(`/projects/${projectKey}/import-jobs`);

// A line of the job's log; `count` is how many times it was written.
export interface ImportJobLogLine {
  id: number;
  level: 'info' | 'warn' | 'error';
  message: string;
  count: number;
  createdAt: string;
  lastAt: string;
}

export const getImportJobLog = (id: number) =>
  request<{ lines: ImportJobLogLine[] }>(`/import-jobs/${id}/log`);

export const pauseImportJob = (id: number) =>
  request<ImportJob>(`/import-jobs/${id}/pause`, { method: 'POST' });

export const resumeImportJob = (id: number) =>
  request<ImportJob>(`/import-jobs/${id}/resume`, { method: 'POST' });

export const cancelImportJob = (id: number) =>
  request<ImportJob>(`/import-jobs/${id}/cancel`, { method: 'POST' });

export interface ExportedComment {
  authorName: string | null;
  authorEmail: string | null;
  body: string;
  createdAt: string;
  replyToIndex: number | null;
}

export interface ExportedWorklog {
  authorName: string;
  authorEmail: string;
  minutes: number;
  spentOn: string;
  note: string | null;
  createdAt: string;
}

export interface ExportedRelation {
  kind: string;
  targetIdentifier: string;
}

export interface ExportedIssue {
  identifier: string;
  title: string;
  description: string;
  state: string;
  labels: string[];
  cycle: string | null;
  priority: string | null;
  startDate: string | null;
  dueDate: string | null;
  parentIdentifier: string | null;
  assigneeEmail: string | null;
  loggedMinutes: number;
  worklogs: ExportedWorklog[];
  comments: ExportedComment[];
  relations: ExportedRelation[];
}

// Mirrors the API's ProjectExportResponse.
export interface ProjectExport {
  exportedAt: string;
  project: { key: string; name: string; description: string };
  states: { name: string; category: string }[];
  labels: { name: string; color: string }[];
  cycles: { name: string; startDate: string; endDate: string; goal: string }[];
  issues: ExportedIssue[];
}

export const exportProject = (projectKey: string) =>
  request<ProjectExport>(`/projects/${projectKey}/import-jobs/export`);
