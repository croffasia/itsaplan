import { request } from '@/lib/api/core/client';

// Per-project repository integration settings, shared by every provider.
// payloadUrl is the URL registered on the repository, and webhookId its last path
// segment; secret authenticates its deliveries. onMergeColumnId is where an issue closed by a merged pull
// request moves (null = the first completed state); onOpenColumnId is where an
// issue moves when a linked pull request is opened (null = no action).
export interface GitSettings {
  enabled: boolean;
  webhookId: string;
  payloadUrl: string;
  secret: string;
  onMergeColumnId: number | null;
  onOpenColumnId: number | null;
  linkbackComments: boolean;
  repositories: GitRepository[];
}

// One repository that has delivered to the project, with the host it came from
// and when its last delivery arrived.
export interface GitRepository {
  repo: string;
  provider: string;
  lastEventAt: string;
}

export type GitConnectionProvider = 'github' | 'gitlab' | 'gitea' | 'forgejo' | 'bitbucket';

// 'one_way': the repository's new issues become issues here, and a status change here
// closes or reopens them. 'two_way': changes of a linked repository issue also come back.
export type IssueSyncMode = 'off' | 'one_way' | 'two_way';

export interface GitManagedRepository {
  id: number;
  externalId: string;
  fullName: string;
  webUrl: string;
  status: 'connected' | 'error';
  lastError: string | null;
  issueSync: IssueSyncMode;
  // Where new issues land; null is the project's first column.
  issueColumnId: number | null;
  issueComments: boolean;
  // In two-way sync with issueComments, a comment written here also goes to the
  // repository issue, under its author's own account on the host.
  issueCommentsPush: boolean;
}

// The project label and the issue type a repository label becomes; either may be null.
export interface RepositoryLabelMapping {
  externalName: string;
  labelId: number | null;
  typeId: number | null;
}

export interface RepositoryLabel {
  name: string;
  // "#rrggbb", or null when the provider sent none.
  color: string | null;
}

// A repository's labels and what each becomes here.
export interface RepositoryMapping {
  labels: RepositoryLabel[];
  labelMappings: RepositoryLabelMapping[];
}

export interface RepositoryIssueImportPage {
  created: number;
  skipped: number;
  nextPage: number | null;
}

// The repository issue an issue was created from.
export interface LinkedRepositoryIssue {
  provider: GitConnectionProvider;
  repository: string;
  number: number;
  url: string | null;
  state: 'open' | 'closed';
  baseUrl: string;
  // Whether a comment written here goes to the repository issue, for an author who
  // connected their account on the host.
  pushComments: boolean;
}

export interface AvailableGitRepositoryPage {
  repositories: AvailableGitRepository[];
  nextPage: number | null;
}

export interface GitProviderConnection {
  id: number;
  provider: GitConnectionProvider;
  authType: 'token' | 'github_app';
  baseUrl: string;
  accountLogin: string;
  repositories: GitManagedRepository[];
  createdAt: string;
  updatedAt: string;
}

export interface AvailableGitRepository {
  externalId: string;
  fullName: string;
  webUrl: string;
  private: boolean;
  managedRepositoryId: number | null;
}

export type GitProvider = 'github' | 'gitlab' | 'gitea' | 'forgejo' | 'bitbucket';

export type PullRequestState = 'open' | 'merged' | 'closed';

export type PipelineStatus = 'pending' | 'running' | 'success' | 'failed' | 'canceled' | 'skipped';

export interface DevelopmentCheck {
  id: number;
  name: string;
  status: PipelineStatus;
  url: string | null;
  updatedAt: string;
}

export interface DevelopmentLink {
  id: number;
  provider: GitProvider;
  repository: string;
  kind: 'pull_request' | 'branch';
  number: number | null;
  title: string;
  url: string | null;
  state: PullRequestState;
  draft: boolean;
  sourceBranch: string | null;
  targetBranch: string;
  headSha: string | null;
  pipelineStatus: PipelineStatus | null;
  pipelineUrl: string | null;
  checkStatus: PipelineStatus | null;
  checks: DevelopmentCheck[];
  updatedAt: string;
}

export interface DevelopmentRepository {
  id: number;
  provider: 'github' | 'gitlab' | 'gitea' | 'forgejo';
  fullName: string;
  webUrl: string;
}

export interface LinkablePullRequest {
  number: number;
  title: string;
  url: string | null;
  state: PullRequestState;
  draft: boolean;
  sourceBranch: string | null;
  targetBranch: string;
  headSha: string | null;
  updatedAt: string;
  linked: boolean;
}

export interface LinkablePullRequestPage {
  pullRequests: LinkablePullRequest[];
  nextPage: number | null;
}

export interface DevelopmentBranchPage {
  branches: string[];
  defaultBranch: string | null;
  nextPage: number | null;
}

export interface CreateIssuePullRequestInput {
  repositoryId: number;
  sourceBranch: string;
  targetBranch: string;
  title: string;
  description: string;
  draft: boolean;
}

// The repository integration (integrations: read to view, edit to change).
export const getGitSettings = (projectKey: string) =>
  request<GitSettings>(`/projects/${projectKey}/settings/git`);

export const updateGitSettings = (
  projectKey: string,
  patch: {
    enabled?: boolean;
    onMergeColumnId?: number | null;
    onOpenColumnId?: number | null;
    linkbackComments?: boolean;
  },
) =>
  request<GitSettings>(`/projects/${projectKey}/settings/git`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const regenerateGitSecret = (projectKey: string) =>
  request<GitSettings>(`/projects/${projectKey}/settings/git/secret`, {
    method: 'POST',
  });

export const listGitProviderConnections = (projectKey: string) =>
  request<GitProviderConnection[]>(`/projects/${projectKey}/settings/git/connections`);

export const listTeamGitProviderConnections = (teamId: number) =>
  request<GitProviderConnection[]>(`/teams/${teamId}/settings/git/connections`);

export const connectGitProvider = (
  teamId: number,
  input: { provider: GitConnectionProvider; baseUrl?: string; token: string; workspace?: string },
) =>
  request<GitProviderConnection>(`/teams/${teamId}/settings/git/connections`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const connectGithubApp = (
  teamId: number,
  input: { baseUrl?: string; appId: string; installationId: string; privateKey: string },
) =>
  request<GitProviderConnection>(`/teams/${teamId}/settings/git/connections/github-app`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const disconnectGitProvider = (teamId: number, connectionId: number) =>
  request<void>(`/teams/${teamId}/settings/git/connections/${connectionId}`, {
    method: 'DELETE',
  });

// A repository a token reaches, with the projects that sync with it.
export interface ReachableGitRepository {
  externalId: string;
  fullName: string;
  webUrl: string;
  projects: { id: number; name: string }[];
}

export interface ReachableGitRepositoryPage {
  repositories: ReachableGitRepository[];
  nextPage: number | null;
}

// The repositories the team's projects sync with through a connection.
export const listTeamGitConnectionSyncedRepositories = (teamId: number, connectionId: number) =>
  request<ReachableGitRepository[]>(
    `/teams/${teamId}/settings/git/connections/${connectionId}/synced-repositories`,
  );

// The repositories whose webhooks a team connection manages.
export const listTeamGitConnectionRepositories = (
  teamId: number,
  connectionId: number,
  params: { page: number; search: string },
) => {
  const query = new URLSearchParams({ page: String(params.page) });
  if (params.search) query.set('search', params.search);
  return request<ReachableGitRepositoryPage>(
    `/teams/${teamId}/settings/git/connections/${connectionId}/repositories?${query}`,
  );
};

export const listAvailableGitRepositories = (
  projectKey: string,
  connectionId: number,
  params: { page?: number; search?: string },
) => {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.search) query.set('search', params.search);
  return request<AvailableGitRepositoryPage>(
    `/projects/${projectKey}/settings/git/connections/${connectionId}/repositories?${query}`,
  );
};

export const connectGitRepositories = (
  projectKey: string,
  connectionId: number,
  externalIds: string[],
) =>
  request<GitProviderConnection>(
    `/projects/${projectKey}/settings/git/connections/${connectionId}/repositories`,
    { method: 'POST', body: JSON.stringify({ externalIds }) },
  );

export const disconnectGitRepository = (
  projectKey: string,
  connectionId: number,
  repositoryId: number,
) =>
  request<void>(
    `/projects/${projectKey}/settings/git/connections/${connectionId}/repositories/${repositoryId}`,
    { method: 'DELETE' },
  );

export const updateGitRepository = (
  projectKey: string,
  repositoryId: number,
  patch: {
    issueSync?: IssueSyncMode;
    issueColumnId?: number | null;
    issueComments?: boolean;
    issueCommentsPush?: boolean;
    labelMappings?: RepositoryLabelMapping[];
  },
) =>
  request<GitManagedRepository>(
    `/projects/${projectKey}/settings/git/repositories/${repositoryId}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  );

export const getGitRepositoryMapping = (projectKey: string, repositoryId: number) =>
  request<RepositoryMapping>(
    `/projects/${projectKey}/settings/git/repositories/${repositoryId}/mapping`,
  );

export const importGitRepositoryIssues = (projectKey: string, repositoryId: number, page: number) =>
  request<RepositoryIssueImportPage>(
    `/projects/${projectKey}/settings/git/repositories/${repositoryId}/issues/import`,
    { method: 'POST', body: JSON.stringify({ page }) },
  );

export const listIssueDevelopmentRepositories = (issueId: number) =>
  request<DevelopmentRepository[]>(`/issues/${issueId}/development/repositories`);

export const listLinkablePullRequests = (
  issueId: number,
  repositoryId: number,
  input: { state: 'open' | 'all'; page: number },
) =>
  request<LinkablePullRequestPage>(
    `/issues/${issueId}/development/repositories/${repositoryId}/pull-requests?${new URLSearchParams(
      { state: input.state, page: String(input.page) },
    )}`,
  );

export const listDevelopmentBranches = (issueId: number, repositoryId: number, page: number) =>
  request<DevelopmentBranchPage>(
    `/issues/${issueId}/development/repositories/${repositoryId}/branches?page=${page}`,
  );

export const linkIssueDevelopment = (
  issueId: number,
  input: { repositoryId: number; number: number },
) =>
  request<DevelopmentLink>(`/issues/${issueId}/development`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const removeIssueDevelopmentLink = (issueId: number, linkId: number) =>
  request<void>(`/issues/${issueId}/development/${linkId}`, { method: 'DELETE' });

export const createIssuePullRequest = (issueId: number, input: CreateIssuePullRequestInput) =>
  request<DevelopmentLink>(`/issues/${issueId}/development/pull-requests`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
