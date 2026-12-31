import {
  db,
  gitIssueLink,
  gitManagedRepository,
  gitProviderConnection,
  gitRepositoryLabel,
  project,
} from '@repo/db';
import { decryptSecret, encryptSecret, type EncryptedSecret } from '@repo/crypto';
import { and, asc, desc, eq, exists, inArray, isNull } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import {
  createProviderPullRequest,
  deleteProviderWebhook,
  createPullRequestComment,
  DEVELOPMENT_PROVIDERS,
  resolveLinkProvider,
  ensureDevelopmentProvider,
  getProviderProfile,
  getProviderPullRequest,
  getProviderRepository,
  installProviderWebhook,
  listProviderBranches,
  listProviderLabels,
  listProviderPullRequests,
  listProviderRepositories,
  type ProviderLabel,
  normalizeProviderBaseUrl,
  type CreateProviderPullRequestInput,
  type DevelopmentProvider,
  type GitProvider,
  type ProviderBranchPage,
  type ProviderConnectionInput,
  type ProviderPullRequestDetails,
  type ProviderPullRequestPage,
  type ProviderRepository,
  type ProviderRepositoryPage,
} from './connections-provider';
import { assertProjectColumn, getOrCreateGitSettings, type GitSettings } from './service';
import { assertIssueLabels, assertIssueType } from '#modules/issues/service';

export interface GitProviderConnectionDto {
  id: number;
  provider: GitProvider;
  baseUrl: string;
  accountLogin: string;
  repositories: GitManagedRepositoryDto[];
  createdAt: string;
  updatedAt: string;
}

export type IssueSyncMode = 'off' | 'one_way' | 'two_way';

export interface GitManagedRepositoryDto {
  id: number;
  externalId: string;
  fullName: string;
  webUrl: string;
  status: 'connected' | 'error';
  lastError: string | null;
  issueSync: IssueSyncMode;
  issueColumnId: number | null;
  issueComments: boolean;
  issueCommentsPush: boolean;
}

export interface RepositoryLabelMapping {
  externalName: string;
  labelId: number | null;
  typeId: number | null;
}

export interface DevelopmentRepositoryDto {
  id: number;
  provider: DevelopmentProvider;
  baseUrl: string;
  fullName: string;
  webUrl: string;
}

// A repository a token reaches, with the projects that sync with it.
export interface ReachableRepositoryDto {
  externalId: string;
  fullName: string;
  webUrl: string;
  projects: { id: number; name: string }[];
}

export interface ReachableRepositoryPageDto {
  repositories: ReachableRepositoryDto[];
  nextPage: number | null;
}

// A repository and one project that syncs with it.
export const syncedRepositoryColumns = {
  externalId: gitManagedRepository.externalId,
  fullName: gitManagedRepository.fullName,
  webUrl: gitManagedRepository.webUrl,
  projectId: project.id,
  projectName: project.name,
};

interface SyncedRepositoryRow {
  externalId: string;
  fullName: string;
  webUrl: string;
  projectId: number;
  projectName: string;
}

export function groupSyncedRepositories(rows: SyncedRepositoryRow[]): ReachableRepositoryDto[] {
  const repositories = new Map<string, ReachableRepositoryDto>();
  for (const { externalId, fullName, webUrl, projectId, projectName } of rows) {
    const repository = repositories.get(externalId) ?? {
      externalId,
      fullName,
      webUrl,
      projects: [],
    };
    repository.projects.push({ id: projectId, name: projectName });
    repositories.set(externalId, repository);
  }
  return [...repositories.values()];
}

// Puts beside each repository of the host's page the projects of `rows` that sync with it,
// matched by the repository's id on the host.
export function withSyncedProjects(
  page: ProviderRepositoryPage,
  rows: SyncedRepositoryRow[],
): ReachableRepositoryPageDto {
  const projects = new Map(
    groupSyncedRepositories(rows).map((repository) => [repository.externalId, repository.projects]),
  );
  return {
    repositories: page.repositories.map(({ externalId, fullName, webUrl }) => ({
      externalId,
      fullName,
      webUrl,
      projects: projects.get(externalId) ?? [],
    })),
    nextPage: page.nextPage,
  };
}

interface ConnectionSecret {
  provider: GitProvider;
  baseUrl: string;
  token: string;
  workspace: string | null;
}

const repositoryColumns = {
  id: gitManagedRepository.id,
  externalId: gitManagedRepository.externalId,
  fullName: gitManagedRepository.fullName,
  webUrl: gitManagedRepository.webUrl,
  status: gitManagedRepository.status,
  lastError: gitManagedRepository.lastError,
  issueSync: gitManagedRepository.issueSync,
  issueColumnId: gitManagedRepository.issueColumnId,
  issueComments: gitManagedRepository.issueComments,
  issueCommentsPush: gitManagedRepository.issueCommentsPush,
};

function mapRepository(row: {
  id: number;
  externalId: string;
  fullName: string;
  webUrl: string;
  status: string;
  lastError: string | null;
  issueSync: string;
  issueColumnId: number | null;
  issueComments: boolean;
  issueCommentsPush: boolean;
}): GitManagedRepositoryDto {
  return {
    ...row,
    status: row.status === 'error' ? 'error' : 'connected',
    issueSync: (['one_way', 'two_way'] as const).find((mode) => mode === row.issueSync) ?? 'off',
  };
}

interface ManagedDevelopmentRepository {
  input: ProviderConnectionInput & { provider: DevelopmentProvider };
  repository: ProviderRepository;
}

// What a call to a repository's provider reads: the connection's token and the repository.
export const providerCallColumns = {
  provider: gitProviderConnection.provider,
  baseUrl: gitProviderConnection.baseUrl,
  ciphertext: gitProviderConnection.ciphertext,
  iv: gitProviderConnection.iv,
  authTag: gitProviderConnection.authTag,
  externalId: gitManagedRepository.externalId,
  fullName: gitManagedRepository.fullName,
  webUrl: gitManagedRepository.webUrl,
};

export function providerCallArgs(
  row: EncryptedSecret & {
    provider: string;
    baseUrl: string;
    externalId: string;
    fullName: string;
    webUrl: string;
  },
): { input: ProviderConnectionInput; repository: ProviderRepository } {
  return {
    input: {
      provider: row.provider as GitProvider,
      baseUrl: row.baseUrl,
      token: decryptSecret(row),
    },
    repository: {
      externalId: row.externalId,
      fullName: row.fullName,
      webUrl: row.webUrl,
      private: false,
    },
  };
}

async function managedDevelopmentRepository(
  projectId: number,
  repositoryId: number,
): Promise<ManagedDevelopmentRepository> {
  const [row] = await db
    .select({
      ...providerCallColumns,
      status: gitManagedRepository.status,
      lastError: gitManagedRepository.lastError,
    })
    .from(gitManagedRepository)
    .innerJoin(
      gitProviderConnection,
      eq(gitManagedRepository.connectionId, gitProviderConnection.id),
    )
    .where(
      and(eq(gitManagedRepository.id, repositoryId), eq(gitManagedRepository.projectId, projectId)),
    )
    .limit(1);
  if (!row) throw new HttpError(404, 'Managed repository not found');
  if (row.status === 'error') throw new HttpError(400, row.lastError ?? 'Webhook update failed');
  ensureDevelopmentProvider(row.provider);
  const { input, repository } = providerCallArgs(row);
  return { input: { ...input, provider: row.provider }, repository };
}

export async function listDevelopmentRepositories(
  projectId: number,
): Promise<DevelopmentRepositoryDto[]> {
  const rows = await db
    .select({
      id: gitManagedRepository.id,
      provider: gitProviderConnection.provider,
      baseUrl: gitProviderConnection.baseUrl,
      fullName: gitManagedRepository.fullName,
      webUrl: gitManagedRepository.webUrl,
    })
    .from(gitManagedRepository)
    .innerJoin(
      gitProviderConnection,
      eq(gitManagedRepository.connectionId, gitProviderConnection.id),
    )
    .where(
      and(
        eq(gitManagedRepository.projectId, projectId),
        eq(gitManagedRepository.status, 'connected'),
        inArray(gitProviderConnection.provider, [...DEVELOPMENT_PROVIDERS]),
      ),
    )
    .orderBy(asc(gitProviderConnection.provider), asc(gitManagedRepository.fullName));
  return rows.map((row) => ({ ...row, provider: row.provider as DevelopmentProvider }));
}

export async function listManagedPullRequests(
  projectId: number,
  repositoryId: number,
  state: 'open' | 'all',
  page: number,
  search: string,
): Promise<{
  provider: DevelopmentProvider;
  repository: string;
  page: ProviderPullRequestPage;
}> {
  const managed = await managedDevelopmentRepository(projectId, repositoryId);
  const [provider, pullRequests] = await Promise.all([
    resolveLinkProvider(managed.input),
    listProviderPullRequests(managed.input, managed.repository, state, page, search.trim()),
  ]);
  return { provider, repository: managed.repository.fullName, page: pullRequests };
}

export async function getManagedPullRequest(
  projectId: number,
  repositoryId: number,
  number: number,
): Promise<{ provider: DevelopmentProvider; details: ProviderPullRequestDetails }> {
  const managed = await managedDevelopmentRepository(projectId, repositoryId);
  const [provider, details] = await Promise.all([
    resolveLinkProvider(managed.input),
    getProviderPullRequest(managed.input, managed.repository, number),
  ]);
  return { provider, details };
}

export async function listManagedBranches(
  projectId: number,
  repositoryId: number,
  page: number,
): Promise<ProviderBranchPage> {
  const managed = await managedDevelopmentRepository(projectId, repositoryId);
  return listProviderBranches(managed.input, managed.repository, page);
}

export async function createManagedPullRequest(
  projectId: number,
  repositoryId: number,
  input: CreateProviderPullRequestInput,
): Promise<{ provider: DevelopmentProvider; details: ProviderPullRequestDetails }> {
  const managed = await managedDevelopmentRepository(projectId, repositoryId);
  // Resolved before the pull request exists, so a failure here leaves nothing unlinked.
  const provider = await resolveLinkProvider(managed.input);
  return {
    provider,
    details: await createProviderPullRequest(managed.input, managed.repository, input),
  };
}

async function repositoriesByConnection(
  projectId: number | undefined,
  connectionIds: number[],
): Promise<Map<number, GitManagedRepositoryDto[]>> {
  if (connectionIds.length === 0) return new Map();
  const rows = await db
    .select({ connectionId: gitManagedRepository.connectionId, ...repositoryColumns })
    .from(gitManagedRepository)
    .where(
      projectId === undefined
        ? inArray(gitManagedRepository.connectionId, connectionIds)
        : and(
            eq(gitManagedRepository.projectId, projectId),
            inArray(gitManagedRepository.connectionId, connectionIds),
          ),
    )
    .orderBy(asc(gitManagedRepository.fullName));
  const grouped = new Map<number, GitManagedRepositoryDto[]>();
  for (const row of rows) {
    const repositories = grouped.get(row.connectionId!) ?? [];
    repositories.push(mapRepository(row));
    grouped.set(row.connectionId!, repositories);
  }
  return grouped;
}

export async function listGitProviderConnections(
  projectId: number,
): Promise<GitProviderConnectionDto[]> {
  const teamId = await projectTeamId(projectId);
  return listTeamGitProviderConnections(teamId, projectId);
}

async function projectTeamId(projectId: number): Promise<number> {
  const [row] = await db
    .select({ teamId: project.teamId })
    .from(project)
    .where(eq(project.id, projectId))
    .limit(1);
  if (!row) throw new HttpError(404, 'Project not found');
  return row.teamId;
}

export async function listTeamGitProviderConnections(
  teamId: number,
  projectId?: number,
): Promise<GitProviderConnectionDto[]> {
  const rows = await db
    .select({
      id: gitProviderConnection.id,
      provider: gitProviderConnection.provider,
      baseUrl: gitProviderConnection.baseUrl,
      accountLogin: gitProviderConnection.accountLogin,
      createdAt: gitProviderConnection.createdAt,
      updatedAt: gitProviderConnection.updatedAt,
    })
    .from(gitProviderConnection)
    .where(eq(gitProviderConnection.teamId, teamId))
    .orderBy(asc(gitProviderConnection.provider), asc(gitProviderConnection.baseUrl));
  const repositories = await repositoriesByConnection(
    projectId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    provider: row.provider as GitProvider,
    baseUrl: row.baseUrl,
    accountLogin: row.accountLogin,
    repositories: repositories.get(row.id) ?? [],
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }));
}

async function connectionSecret(id: number, projectId: number): Promise<ConnectionSecret> {
  return teamConnectionSecret(id, await projectTeamId(projectId));
}

async function teamConnection(id: number, teamId: number) {
  const [row] = await db
    .select()
    .from(gitProviderConnection)
    .where(and(eq(gitProviderConnection.id, id), eq(gitProviderConnection.teamId, teamId)))
    .limit(1);
  if (!row) throw new HttpError(404, 'Provider connection not found');
  return row;
}

async function teamConnectionSecret(id: number, teamId: number): Promise<ConnectionSecret> {
  return secretOf(await teamConnection(id, teamId));
}

function secretOf(row: typeof gitProviderConnection.$inferSelect): ConnectionSecret {
  if (!['github', 'gitlab', 'gitea', 'forgejo', 'bitbucket'].includes(row.provider)) {
    throw new HttpError(400, 'Unknown Git provider');
  }
  return {
    provider: row.provider as GitProvider,
    baseUrl: row.baseUrl,
    token: decryptSecret(row),
    workspace: row.workspace,
  };
}

function providerInput(connection: ConnectionSecret): ProviderConnectionInput {
  return {
    provider: connection.provider,
    baseUrl: connection.baseUrl,
    token: connection.token,
    workspace: connection.workspace,
  };
}

export async function connectGitProvider(
  teamId: number,
  input: { provider: GitProvider; baseUrl?: string; token: string; workspace?: string },
): Promise<GitProviderConnectionDto> {
  const token = input.token.trim();
  if (!token) throw new HttpError(400, 'token is required');
  const baseUrl = await normalizeProviderBaseUrl(input.provider, input.baseUrl);
  const workspace = (input.provider === 'bitbucket' && input.workspace?.trim()) || null;
  const connectionInput = { provider: input.provider, baseUrl, token, workspace };
  const { login: accountLogin } = await getProviderProfile(connectionInput);
  const encrypted = encryptSecret(token);
  // A team can hold several connections of one account: the migration from
  // project-owned connections keeps each project's token. Saving the account
  // rotates all of them.
  let rows = await db
    .update(gitProviderConnection)
    .set({ ...encrypted, updatedAt: new Date() })
    .where(
      and(
        eq(gitProviderConnection.teamId, teamId),
        eq(gitProviderConnection.provider, input.provider),
        eq(gitProviderConnection.baseUrl, baseUrl),
        eq(gitProviderConnection.accountLogin, accountLogin),
        // A personal workspace has its owner's name, so a workspace's access token and its
        // owner's API token are separate connections.
        workspace
          ? eq(gitProviderConnection.workspace, workspace)
          : isNull(gitProviderConnection.workspace),
      ),
    )
    .returning({ id: gitProviderConnection.id });
  if (rows.length === 0) {
    rows = await db
      .insert(gitProviderConnection)
      .values({ teamId, provider: input.provider, baseUrl, accountLogin, workspace, ...encrypted })
      .returning({ id: gitProviderConnection.id });
  }
  const connectionId = rows[0]?.id;
  if (!connectionId) throw new HttpError(500, 'Provider connection was not stored');
  for (const row of rows) {
    await reconcileConnectionWebhooks(row.id, connectionInput);
  }
  const connections = await listTeamGitProviderConnections(teamId);
  const connection = connections.find((item) => item.id === connectionId);
  if (!connection) throw new HttpError(500, 'Provider connection was not stored');
  return connection;
}

async function reconcileConnectionWebhooks(
  connectionId: number,
  input: ProviderConnectionInput,
): Promise<void> {
  const repositories = await db
    .select()
    .from(gitManagedRepository)
    .where(eq(gitManagedRepository.connectionId, connectionId));
  const settingsByProject = new Map<number, GitSettings>();
  for (const repository of repositories) {
    let settings = settingsByProject.get(repository.projectId);
    if (!settings) {
      settings = await getOrCreateGitSettings(repository.projectId);
      settingsByProject.set(repository.projectId, settings);
    }
    await reconcileRepositoryWebhook(input, repository, settings);
  }
}

async function reconcileRepositoryWebhook(
  input: ProviderConnectionInput,
  repository: typeof gitManagedRepository.$inferSelect,
  settings: GitSettings,
): Promise<void> {
  try {
    const webhookExternalId = await installProviderWebhook(
      input,
      {
        externalId: repository.externalId,
        fullName: repository.fullName,
        webUrl: repository.webUrl,
        private: false,
      },
      settings.payloadUrl,
      settings.secret,
      repository.webhookExternalId,
      repository.issueSync !== 'off',
    );
    await db
      .update(gitManagedRepository)
      .set({ webhookExternalId, status: 'connected', lastError: null, updatedAt: new Date() })
      .where(eq(gitManagedRepository.id, repository.id));
  } catch (error) {
    await db
      .update(gitManagedRepository)
      .set({
        status: 'error',
        lastError: error instanceof Error ? error.message : 'Webhook update failed',
        updatedAt: new Date(),
      })
      .where(eq(gitManagedRepository.id, repository.id));
  }
}

export async function listAvailableRepositories(
  projectId: number,
  connectionId: number,
  page: number,
  search: string,
) {
  const connection = await connectionSecret(connectionId, projectId);
  const result = await listProviderRepositories(providerInput(connection), page, search.trim());
  const managed = await db
    .select({ id: gitManagedRepository.id, externalId: gitManagedRepository.externalId })
    .from(gitManagedRepository)
    .where(
      and(
        eq(gitManagedRepository.projectId, projectId),
        eq(gitManagedRepository.connectionId, connectionId),
      ),
    );
  const managedByExternalId = new Map(managed.map((repo) => [repo.externalId, repo.id]));
  return {
    repositories: result.repositories.map((repo) => ({
      ...repo,
      managedRepositoryId: managedByExternalId.get(repo.externalId) ?? null,
    })),
    nextPage: result.nextPage,
  };
}

// The team's projects that sync with a repository through a connection, for every
// repository or for those among `externalIds`.
function connectionSyncedRows(connectionId: number, externalIds?: string[]) {
  return db
    .select(syncedRepositoryColumns)
    .from(gitManagedRepository)
    .innerJoin(project, eq(project.id, gitManagedRepository.projectId))
    .where(
      and(
        eq(gitManagedRepository.connectionId, connectionId),
        externalIds && inArray(gitManagedRepository.externalId, externalIds),
      ),
    )
    .orderBy(asc(gitManagedRepository.fullName), asc(project.name));
}

// The repositories the team's projects sync with through a connection, read without
// asking the host.
export async function listConnectionSyncedRepositories(
  teamId: number,
  connectionId: number,
): Promise<ReachableRepositoryDto[]> {
  const [connection] = await db
    .select({ id: gitProviderConnection.id })
    .from(gitProviderConnection)
    .where(
      and(eq(gitProviderConnection.id, connectionId), eq(gitProviderConnection.teamId, teamId)),
    )
    .limit(1);
  if (!connection) throw new HttpError(404, 'Provider connection not found');
  return groupSyncedRepositories(await connectionSyncedRows(connectionId));
}

// The repositories whose webhooks a team connection manages, with the team's projects
// that sync with each.
export async function listConnectionRepositories(
  teamId: number,
  connectionId: number,
  page: number,
  search: string,
): Promise<ReachableRepositoryPageDto> {
  const connection = await teamConnectionSecret(connectionId, teamId);
  const result = await listProviderRepositories(providerInput(connection), page, search.trim());
  const externalIds = result.repositories.map((repository) => repository.externalId);
  return withSyncedProjects(result, await connectionSyncedRows(connectionId, externalIds));
}

export async function connectRepositories(
  projectId: number,
  connectionId: number,
  externalIds: string[],
): Promise<GitProviderConnectionDto> {
  const ids = [...new Set(externalIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) throw new HttpError(400, 'Select at least one repository');
  if (ids.length > 50) throw new HttpError(400, 'Select at most 50 repositories');
  const connection = await connectionSecret(connectionId, projectId);
  const existing = await db
    .select()
    .from(gitManagedRepository)
    .where(
      and(
        eq(gitManagedRepository.projectId, projectId),
        inArray(gitManagedRepository.externalId, ids),
      ),
    )
    // A project can have one repository in two rows. The first is reused: one with issue
    // links, then a disconnected one.
    .orderBy(
      desc(
        exists(
          db
            .select()
            .from(gitIssueLink)
            .where(eq(gitIssueLink.repositoryId, gitManagedRepository.id)),
        ),
      ),
      desc(isNull(gitManagedRepository.connectionId)),
      asc(gitManagedRepository.id),
    );
  const settings = await getOrCreateGitSettings(projectId);
  for (const externalId of ids) {
    const rows = existing.filter((row) => row.externalId === externalId);
    if (rows.some((row) => row.connectionId === connectionId)) continue;
    const repository = await getProviderRepository(providerInput(connection), externalId);
    // One the project disconnected, or has through another connection, moves to this one, so
    // its issues stay linked. An id is unique only on its host.
    const host = new URL(repository.webUrl).origin;
    const known = rows.find((row) => new URL(row.webUrl).origin === host);
    const webhookExternalId = await installProviderWebhook(
      providerInput(connection),
      repository,
      settings.payloadUrl,
      settings.secret,
      null,
      known !== undefined && known.issueSync !== 'off',
    );
    const fields = {
      connectionId,
      fullName: repository.fullName,
      webUrl: repository.webUrl,
      webhookExternalId,
    };
    if (known)
      await db
        .update(gitManagedRepository)
        .set({ ...fields, status: 'connected', lastError: null, updatedAt: new Date() })
        .where(eq(gitManagedRepository.id, known.id));
    else
      await db
        .insert(gitManagedRepository)
        .values({ projectId, externalId: repository.externalId, ...fields });
  }
  return connectionDto(projectId, connectionId);
}

async function connectionDto(projectId: number, connectionId: number) {
  const connections = await listGitProviderConnections(projectId);
  const connection = connections.find((item) => item.id === connectionId);
  if (!connection) throw new HttpError(404, 'Provider connection not found');
  return connection;
}

export async function disconnectRepository(
  projectId: number,
  connectionId: number,
  repositoryId: number,
): Promise<{ failedWebhooks: number }> {
  const connection = await teamConnection(connectionId, await projectTeamId(projectId));
  const [row] = await db
    .select()
    .from(gitManagedRepository)
    .where(
      and(
        eq(gitManagedRepository.id, repositoryId),
        eq(gitManagedRepository.connectionId, connectionId),
        eq(gitManagedRepository.projectId, projectId),
      ),
    )
    .limit(1);
  if (!row) throw new HttpError(404, 'Managed repository not found');
  await db
    .update(gitManagedRepository)
    .set({ connectionId: null, updatedAt: new Date() })
    .where(eq(gitManagedRepository.id, repositoryId));
  return { failedWebhooks: await removeUnusedWebhooks(connection, [row]) };
}

export async function disconnectGitProvider(
  teamId: number,
  connectionId: number,
): Promise<{ failedWebhooks: number }> {
  const connection = await teamConnection(connectionId, teamId);
  const repositories = await db
    .select()
    .from(gitManagedRepository)
    .where(eq(gitManagedRepository.connectionId, connection.id));
  await db.delete(gitProviderConnection).where(eq(gitProviderConnection.id, connection.id));
  return { failedWebhooks: await removeUnusedWebhooks(connection, repositories) };
}

// Removes the webhooks of a project's repositories. They are read while the project still
// has its rows, and removed at the host once it is deleted.
export async function projectWebhookCleanup(projectId: number): Promise<() => Promise<void>> {
  const targets = await db
    .select({ connection: gitProviderConnection, repository: gitManagedRepository })
    .from(gitManagedRepository)
    .innerJoin(
      gitProviderConnection,
      eq(gitManagedRepository.connectionId, gitProviderConnection.id),
    )
    .where(eq(gitManagedRepository.projectId, projectId));
  return async () => {
    await removeWebhooks(targets);
  };
}

// Leaves a webhook that a repository connected through another connection still uses.
async function removeUnusedWebhooks(
  connection: typeof gitProviderConnection.$inferSelect,
  repositories: (typeof gitManagedRepository.$inferSelect)[],
): Promise<number> {
  const connected = await db
    .select({
      externalId: gitManagedRepository.externalId,
      webhookExternalId: gitManagedRepository.webhookExternalId,
    })
    .from(gitManagedRepository)
    .innerJoin(
      gitProviderConnection,
      eq(gitManagedRepository.connectionId, gitProviderConnection.id),
    )
    .where(
      and(
        eq(gitProviderConnection.baseUrl, connection.baseUrl),
        inArray(
          gitManagedRepository.externalId,
          repositories.map((repository) => repository.externalId),
        ),
      ),
    );
  const unused = repositories.filter(
    (repository) =>
      !connected.some(
        (row) =>
          row.externalId === repository.externalId &&
          row.webhookExternalId === repository.webhookExternalId,
      ),
  );
  return removeWebhooks(unused.map((repository) => ({ connection, repository })));
}

// Best-effort: a token that is revoked or cannot be decrypted, or a host that is down, must
// not keep a connection, repository or project from being removed. A webhook the host did
// not remove stays there. The calls run together, so a host that does not answer costs one
// timeout. Returns how many webhooks failed to remove.
async function removeWebhooks(
  targets: {
    connection: typeof gitProviderConnection.$inferSelect;
    repository: typeof gitManagedRepository.$inferSelect;
  }[],
): Promise<number> {
  const results = await Promise.allSettled(
    targets.map(async ({ connection, repository }) =>
      deleteProviderWebhook(
        providerInput(secretOf(connection)),
        {
          externalId: repository.externalId,
          fullName: repository.fullName,
          webUrl: repository.webUrl,
          private: false,
        },
        repository.webhookExternalId,
      ),
    ),
  );
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error(
        `[git] webhook of ${targets[index]!.repository.fullName} not removed:`,
        result.reason instanceof Error ? result.reason.message : result.reason,
      );
    }
  });
  return results.filter((result) => result.status === 'rejected').length;
}

export async function reconcileManagedWebhooks(
  projectId: number,
  settings: GitSettings,
): Promise<void> {
  const connections = await listGitProviderConnections(projectId);
  for (const item of connections) {
    const input = providerInput(await connectionSecret(item.id, projectId));
    const repositories = await db
      .select()
      .from(gitManagedRepository)
      .where(
        and(
          eq(gitManagedRepository.projectId, projectId),
          eq(gitManagedRepository.connectionId, item.id),
        ),
      );
    for (const repository of repositories) {
      await reconcileRepositoryWebhook(input, repository, settings);
    }
  }
}

export async function postPullRequestLinkback(
  projectId: number,
  provider: GitProvider,
  repository: string,
  number: number,
  body: string,
): Promise<boolean> {
  const [row] = await db
    .select(providerCallColumns)
    .from(gitManagedRepository)
    .innerJoin(
      gitProviderConnection,
      eq(gitManagedRepository.connectionId, gitProviderConnection.id),
    )
    .where(
      and(
        eq(gitManagedRepository.projectId, projectId),
        eq(gitProviderConnection.provider, provider),
        eq(gitManagedRepository.fullName, repository),
      ),
    )
    .limit(1);
  if (!row) return false;
  const call = providerCallArgs(row);
  await createPullRequestComment(call.input, call.repository, number, body);
  return true;
}

// A row whose label or type was deleted in the project is left pointing at nothing.
function mapsToSomething(mapping: RepositoryLabelMapping): boolean {
  return mapping.labelId != null || mapping.typeId != null;
}

// The repository's labels and what each one becomes here. A mapped label the
// repository has since deleted stays listed, so it can be unmapped.
export async function getRepositoryMapping(
  projectId: number,
  repositoryId: number,
): Promise<{
  labels: ProviderLabel[];
  labelMappings: RepositoryLabelMapping[];
}> {
  const managed = await managedDevelopmentRepository(projectId, repositoryId);
  const [labels, labelMappings] = await Promise.all([
    listProviderLabels(managed.input, managed.repository),
    db
      .select({
        externalName: gitRepositoryLabel.externalName,
        labelId: gitRepositoryLabel.labelId,
        typeId: gitRepositoryLabel.typeId,
      })
      .from(gitRepositoryLabel)
      .where(eq(gitRepositoryLabel.repositoryId, repositoryId)),
  ]);
  const labelNames = new Set(labels.map((label) => label.name));
  const goneLabels = labelMappings
    .filter((mapping) => !labelNames.has(mapping.externalName))
    .map((mapping) => ({ name: mapping.externalName, color: null }));
  return {
    labels: [...labels, ...goneLabels].sort((a, b) => a.name.localeCompare(b.name)),
    labelMappings: labelMappings.filter(mapsToSomething),
  };
}

export async function updateManagedRepository(
  projectId: number,
  repositoryId: number,
  patch: {
    issueSync?: IssueSyncMode;
    issueColumnId?: number | null;
    issueComments?: boolean;
    issueCommentsPush?: boolean;
    labelMappings?: RepositoryLabelMapping[];
  },
): Promise<GitManagedRepositoryDto> {
  const [row] = await db
    .select({
      repository: gitManagedRepository,
      connectionId: gitProviderConnection.id,
      provider: gitProviderConnection.provider,
    })
    .from(gitManagedRepository)
    .innerJoin(
      gitProviderConnection,
      eq(gitManagedRepository.connectionId, gitProviderConnection.id),
    )
    .where(
      and(eq(gitManagedRepository.id, repositoryId), eq(gitManagedRepository.projectId, projectId)),
    )
    .limit(1);
  if (!row) throw new HttpError(404, 'Managed repository not found');
  const issuesOn = (mode: string) => mode !== 'off';
  if (
    patch.issueSync &&
    issuesOn(patch.issueSync) &&
    !(DEVELOPMENT_PROVIDERS as readonly string[]).includes(row.provider)
  )
    throw new HttpError(400, 'Bitbucket repositories cannot sync issues');
  await assertProjectColumn(projectId, patch.issueColumnId);
  const labelMappings = patch.labelMappings?.filter(mapsToSomething);
  if (labelMappings) {
    await assertIssueLabels(
      projectId,
      labelMappings.flatMap((mapping) => (mapping.labelId == null ? [] : [mapping.labelId])),
    );
    for (const mapping of labelMappings) await assertIssueType(projectId, mapping.typeId);
  }

  const fields: Partial<typeof gitManagedRepository.$inferInsert> = {};
  if (patch.issueSync !== undefined) fields.issueSync = patch.issueSync;
  if (patch.issueColumnId !== undefined) fields.issueColumnId = patch.issueColumnId;
  if (patch.issueComments !== undefined) fields.issueComments = patch.issueComments;
  if (patch.issueCommentsPush !== undefined) fields.issueCommentsPush = patch.issueCommentsPush;
  const [updated] = await db
    .update(gitManagedRepository)
    .set({ ...fields, updatedAt: new Date() })
    .where(eq(gitManagedRepository.id, repositoryId))
    .returning();
  if (labelMappings) {
    // One mapping per repository label: the last mapping of a name wins.
    const byName = new Map(labelMappings.map((mapping) => [mapping.externalName, mapping]));
    await db.transaction(async (tx) => {
      await tx.delete(gitRepositoryLabel).where(eq(gitRepositoryLabel.repositoryId, repositoryId));
      if (byName.size > 0)
        await tx
          .insert(gitRepositoryLabel)
          .values([...byName.values()].map((mapping) => ({ repositoryId, ...mapping })));
    });
  }
  // The webhook carries issue events only while the sync is on.
  if (updated && issuesOn(updated.issueSync) !== issuesOn(row.repository.issueSync)) {
    const connection = await connectionSecret(row.connectionId, projectId);
    await reconcileRepositoryWebhook(
      providerInput(connection),
      updated,
      await getOrCreateGitSettings(projectId),
    );
  }
  const [current] = await db
    .select(repositoryColumns)
    .from(gitManagedRepository)
    .where(eq(gitManagedRepository.id, repositoryId));
  return mapRepository(current!);
}
