import { t } from 'elysia';
import { GIT_PROVIDER_KEYS } from './providers';
import { DEVELOPMENT_PROVIDERS } from './connections-provider';

export const webhookParams = t.Object({ webhookId: t.String() });

export const webhookBody = t.String();

export const WebhookAckResponse = t.Object({ ok: t.Boolean(), handled: t.String() });

// Where an activity entry came from: a repository host, or a source an extension of the api
// adds (setActorSources). Without actorUserId, actorName is the account on the host or the
// name the source gave.
export const ActorSourceResponse = t.Nullable(t.String());

// The copy of a comment on the synced repository issue.
export const RepositoryCommentResponse = t.Nullable(
  t.Object({ provider: t.UnionEnum(GIT_PROVIDER_KEYS), url: t.String() }),
);

export const DevelopmentRepositoryResponse = t.Object({
  id: t.Number(),
  provider: t.Union([
    t.Literal('github'),
    t.Literal('gitlab'),
    t.Literal('gitea'),
    t.Literal('forgejo'),
  ]),
  baseUrl: t.String({
    description: 'Address of the provider instance, such as https://github.com.',
  }),
  fullName: t.String({ description: "The repository's path on its provider, such as owner/name." }),
  webUrl: t.String(),
});

const PipelineStatusResponse = t.Union([
  t.Literal('pending'),
  t.Literal('running'),
  t.Literal('success'),
  t.Literal('failed'),
  t.Literal('canceled'),
  t.Literal('skipped'),
]);

const DevelopmentCheckResponse = t.Object({
  id: t.Number(),
  name: t.String(),
  status: PipelineStatusResponse,
  url: t.Nullable(t.String()),
  updatedAt: t.String(),
});

export const DevelopmentLinkResponse = t.Object({
  id: t.Number(),
  provider: t.Union([
    t.Literal('github'),
    t.Literal('gitlab'),
    t.Literal('gitea'),
    t.Literal('forgejo'),
    t.Literal('bitbucket'),
  ]),
  repository: t.String(),
  kind: t.Union([t.Literal('pull_request'), t.Literal('branch')]),
  number: t.Nullable(t.Number()),
  title: t.String(),
  url: t.Nullable(t.String()),
  state: t.Union([t.Literal('open'), t.Literal('merged'), t.Literal('closed')]),
  draft: t.Boolean(),
  sourceBranch: t.Nullable(t.String()),
  targetBranch: t.String(),
  headSha: t.Nullable(t.String()),
  pipelineStatus: t.Nullable(PipelineStatusResponse),
  pipelineUrl: t.Nullable(t.String()),
  checkStatus: t.Nullable(PipelineStatusResponse),
  checks: t.Array(DevelopmentCheckResponse),
  updatedAt: t.String(),
});

// The repository integration DTO (GitSettings from the service).
export const GitSettingsResponse = t.Object({
  enabled: t.Boolean(),
  webhookId: t.String(),
  payloadUrl: t.String(),
  secret: t.String(),
  onMergeColumnId: t.Nullable(t.Number()),
  onOpenColumnId: t.Nullable(t.Number()),
  linkbackComments: t.Boolean(),
  repositories: t.Array(
    t.Object({ repo: t.String(), provider: t.String(), lastEventAt: t.String() }),
  ),
});

export const updateGitSettingsBody = t.Object({
  enabled: t.Optional(t.Boolean()),
  onMergeColumnId: t.Optional(t.Nullable(t.Number())),
  onOpenColumnId: t.Optional(t.Nullable(t.Number())),
  linkbackComments: t.Optional(t.Boolean()),
});

export const GitProvider = t.Union([
  t.Literal('github'),
  t.Literal('gitlab'),
  t.Literal('gitea'),
  t.Literal('forgejo'),
  t.Literal('bitbucket'),
]);

const IssueSyncMode = t.Union([t.Literal('off'), t.Literal('one_way'), t.Literal('two_way')], {
  description:
    "'one_way': new repository issues become issues and a status change here closes or " +
    "reopens them. 'two_way': changes of a linked repository issue also come back.",
});

export const GitManagedRepositoryResponse = t.Object({
  id: t.Number(),
  externalId: t.String(),
  fullName: t.String(),
  webUrl: t.String(),
  status: t.Union([t.Literal('connected'), t.Literal('error')]),
  lastError: t.Nullable(t.String()),
  issueSync: IssueSyncMode,
  issueColumnId: t.Nullable(t.Number({ description: 'Null puts new issues in the first column.' })),
  issueComments: t.Boolean(),
  issueCommentsPush: t.Boolean({
    description:
      "In two-way sync with issueComments, a comment written here also goes to the repository issue, under its author's own account on the host.",
  }),
});

const RepositoryLabelMapping = t.Object({
  externalName: t.String({ minLength: 1, maxLength: 200 }),
  labelId: t.Nullable(t.Number()),
  typeId: t.Nullable(t.Number()),
});

export const updateManagedRepositoryBody = t.Object({
  issueSync: t.Optional(IssueSyncMode),
  issueColumnId: t.Optional(t.Nullable(t.Number())),
  issueComments: t.Optional(t.Boolean()),
  issueCommentsPush: t.Optional(t.Boolean()),
  labelMappings: t.Optional(t.Array(RepositoryLabelMapping, { maxItems: 500 })),
});

export const RepositoryMappingResponse = t.Object({
  labels: t.Array(t.Object({ name: t.String(), color: t.Nullable(t.String()) })),
  labelMappings: t.Array(RepositoryLabelMapping),
});

export const importRepositoryIssuesBody = t.Object({
  page: t.Optional(t.Number({ minimum: 1 })),
});

export const ImportRepositoryIssuesResponse = t.Object({
  created: t.Number(),
  skipped: t.Number(),
  nextPage: t.Nullable(t.Number()),
});

export const LinkedRepositoryIssueResponse = t.Object({
  provider: GitProvider,
  repository: t.String(),
  number: t.Number(),
  url: t.Nullable(t.String()),
  state: t.Union([t.Literal('open'), t.Literal('closed')]),
  baseUrl: t.String({
    description: 'Address of the provider instance, such as https://github.com.',
  }),
  pushComments: t.Boolean({
    description:
      'Whether a comment written here goes to the repository issue, for an author who connected their account on the host.',
  }),
});

const GitAuthType = t.Union([t.Literal('token'), t.Literal('github_app')]);

export const GitProviderConnectionResponse = t.Object({
  id: t.Number(),
  provider: GitProvider,
  authType: GitAuthType,
  baseUrl: t.String(),
  accountLogin: t.String(),
  repositories: t.Array(GitManagedRepositoryResponse),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const GitProviderConnectionListResponse = t.Array(GitProviderConnectionResponse);

export const createGitProviderConnectionBody = t.Object({
  provider: GitProvider,
  baseUrl: t.Optional(t.String({ maxLength: 2048 })),
  token: t.String({ minLength: 1, maxLength: 8192 }),
  workspace: t.Optional(
    t.String({
      maxLength: 100,
      pattern: '^[A-Za-z0-9._-]*$',
      description:
        'The workspace of a Bitbucket access token. Leave it out for an API token, which ' +
        'signs in as its user.',
    }),
  ),
});

export const createGithubAppConnectionBody = t.Object({
  baseUrl: t.Optional(t.String({ maxLength: 2048 })),
  appId: t.String({ minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9.]+$' }),
  installationId: t.String({ minLength: 1, maxLength: 20, pattern: '^[0-9]+$' }),
  privateKey: t.String({ minLength: 1, maxLength: 8192 }),
});

export const gitProviderConnectionParams = t.Object({
  projectKey: t.String(),
  connectionId: t.Numeric(),
});

export const teamGitProviderConnectionParams = t.Object({
  teamId: t.Numeric(),
  connectionId: t.Numeric(),
});

export const gitManagedRepositoryParams = t.Object({
  projectKey: t.String(),
  connectionId: t.Numeric(),
  repositoryId: t.Numeric(),
});

export const managedRepositoryParams = t.Object({
  projectKey: t.String(),
  repositoryId: t.Numeric(),
});

export const availableRepositoriesQuery = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1 })),
  search: t.Optional(t.String({ maxLength: 200 })),
});

export const AvailableGitRepositoryResponse = t.Object({
  externalId: t.String(),
  fullName: t.String(),
  webUrl: t.String(),
  private: t.Boolean(),
  managedRepositoryId: t.Nullable(t.Number()),
});

export const AvailableGitRepositoryPageResponse = t.Object({
  repositories: t.Array(AvailableGitRepositoryResponse),
  nextPage: t.Nullable(t.Number()),
});

export const ReachableGitRepositoryResponse = t.Object({
  externalId: t.String(),
  fullName: t.String(),
  webUrl: t.String(),
  projects: t.Array(t.Object({ id: t.Number(), name: t.String() })),
});

export const ReachableGitRepositoryPageResponse = t.Object({
  repositories: t.Array(ReachableGitRepositoryResponse),
  nextPage: t.Nullable(t.Number()),
});

export const connectRepositoriesBody = t.Object({
  externalIds: t.Array(t.String({ minLength: 1, maxLength: 200 }), {
    minItems: 1,
    maxItems: 50,
  }),
});

const DevelopmentProviderSchema = t.UnionEnum(DEVELOPMENT_PROVIDERS);

export const GitAccountResponse = t.Object({
  id: t.Number(),
  provider: DevelopmentProviderSchema,
  baseUrl: t.String(),
  accountLogin: t.String(),
  createdAt: t.String(),
});

export const gitAccountBody = t.Object({
  provider: DevelopmentProviderSchema,
  baseUrl: t.Optional(t.String({ maxLength: 2048 })),
  token: t.String({ minLength: 1, maxLength: 8192 }),
});

export const GitAccountCheckResponse = t.Object({
  provider: DevelopmentProviderSchema,
  baseUrl: t.String(),
  accountLogin: t.String(),
  accountName: t.Nullable(t.String()),
  avatarUrl: t.Nullable(t.String()),
});

export const gitAccountParams = t.Object({ accountId: t.Numeric() });
