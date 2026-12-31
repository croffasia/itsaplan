import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';

export const credentialParams = t.Object({
  teamId: t.Numeric(),
  credentialId: t.Numeric(),
});

export const providerParams = t.Object({
  teamId: t.Numeric(),
  provider: t.String({
    description: "LLM provider key from list_integrations, such as 'anthropic'.",
  }),
});

const INTEGRATION_KINDS = ['llm', 'tool', 'service'] as const;

export const integrationOptionsQuery = t.Object({
  kind: t.Optional(
    t.UnionEnum([...INTEGRATION_KINDS], {
      default: undefined,
      description: 'Only the integrations of this kind.',
    }),
  ),
});

// A stored credential DTO — never carries the secret, only the redacted view.
export const CredentialResponse = t.Object({
  id: t.Number(),
  teamId: t.Number(),
  integrationKey: t.String(),
  label: t.Nullable(t.String()),
  redacted: t.Record(t.String(), t.Any()),
  createdAt: t.String(),
});

export const CredentialPageResponse = pageResponse(CredentialResponse);

export const credentialListQuery = t.Object({
  search: t.Optional(
    t.String({
      maxLength: 200,
      description: 'Matches integration name, key or credential label.',
    }),
  ),
  kind: t.Optional(
    t.String({
      pattern: '^(llm|tool|service)(,(llm|tool|service))*$',
      description: 'Comma-separated kinds. Omit for all.',
    }),
  ),
  ...pageQueryFields,
});

const ConfigFieldResponse = t.Object({
  key: t.String(),
  label: t.String(),
  type: t.String(),
  required: t.Boolean(),
  placeholder: t.Optional(t.String()),
  help: t.Optional(t.String()),
  group: t.Optional(t.String()),
});

const IconResponse = t.Object(
  { path: t.String(), color: t.Optional(t.String()) },
  { description: 'A brand mark: one SVG path in a 24×24 box and its fill color.' },
);

const IntegrationResponse = t.Object({
  key: t.String(),
  label: t.String(),
  kind: t.String(),
  description: t.Optional(
    t.String({ description: 'What the service is and what agents do with it, in one sentence.' }),
  ),
  icon: t.Optional(IconResponse),
  website: t.Optional(
    t.String({ description: "The service's homepage; an AI provider's models page." }),
  ),
  credentialOptional: t.Optional(
    t.Boolean({ description: 'Its tools also run with no credential, on a keyless tier.' }),
  ),
  requiresLabel: t.Optional(
    t.Boolean({ description: 'Credentials of this integration must carry a name.' }),
  ),
  credentialSchema: t.Array(ConfigFieldResponse),
  tools: t.Array(
    t.Object({
      key: t.String(),
      label: t.String(),
      description: t.String(),
      scopes: t.Optional(t.Array(t.String())),
      group: t.Optional(t.String()),
    }),
  ),
  groups: t.Optional(
    t.Array(
      t.Object({
        name: t.String(),
        description: t.Optional(t.String()),
        icon: t.Optional(IconResponse),
      }),
      {
        description:
          "Groups of its tools listed apart when adding tools, each on the integration's credential.",
      },
    ),
  ),
  recommended: t.Optional(
    t.Boolean({ description: 'Listed first when adding tools, before the rest by name.' }),
  ),
  locked: t.Optional(
    t.Boolean({
      description:
        'Comes with another edition of the app: it is listed, and no credential or tool of it can be added.',
    }),
  ),
});

export const IntegrationCatalogResponse = t.Array(IntegrationResponse);

export const ProviderModelListResponse = t.Array(t.Object({ id: t.String(), name: t.String() }));

// A connected integration as a picker option: what it is and what it is called.
// Carries no credential fields, redacted or otherwise.
const IntegrationOptionResponse = t.Object({
  id: t.Number(),
  integrationKey: t.String(),
  kind: t.UnionEnum([...INTEGRATION_KINDS]),
  label: t.Nullable(t.String()),
});

export const IntegrationOptionListResponse = t.Array(IntegrationOptionResponse);

export const createCredentialBody = t.Object({
  integrationKey: t.String({ minLength: 1 }),
  label: t.Optional(t.Nullable(t.String())),
  credential: t.Record(t.String(), t.Any()),
});

export const updateCredentialBody = t.Object({
  label: t.Optional(t.Nullable(t.String())),
  credential: t.Optional(t.Record(t.String(), t.Any())),
});

export const checkCredentialBody = t.Omit(createCredentialBody, ['label']);

export const checkStoredCredentialBody = t.Object({
  credential: t.Record(t.String(), t.Any(), {
    description: 'Only the fields being changed. Secret fields left out are the stored ones.',
  }),
});

export const CredentialCheckResponse = t.Object({
  result: t.Union(
    [t.Literal('valid'), t.Literal('rejected'), t.Literal('unavailable'), t.Literal('unknown')],
    {
      description:
        'What the service said: "rejected" is a clear refusal, "unavailable" a check that got no clear answer, "unknown" a credential that cannot be checked from here.',
    },
  ),
});

export const DiscoveredMcpToolResponse = t.Object({
  key: t.String(),
  name: t.String(),
  description: t.String(),
});

export const McpServerRefreshResponse = t.Object({
  credentialId: t.Number(),
  tools: t.Array(DiscoveredMcpToolResponse),
});
