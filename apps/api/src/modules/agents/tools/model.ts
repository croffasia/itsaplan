import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';

export { agentParams } from '../model';

export const toolParams = t.Object({
  teamId: t.Numeric(),
  agentToolId: t.Numeric({ description: 'Configured tool id from list_configured_tools.' }),
});

// A built-in agent action in the catalog (ToolMeta from ../core/runtime/tools).
// `always` marks the read-only actions granted unconditionally, that cannot be
// toggled off.
const ToolMetaResponse = t.Object({
  key: t.String(),
  group: t.String(),
  label: t.String(),
  description: t.String(),
  always: t.Boolean(),
  locked: t.Optional(
    t.Boolean({ description: 'Listed and kept on the agents that have it, and given to none.' }),
  ),
  // [resource, action] on the role matrix, from the route behind the action. Absent
  // when no route backs it, or when its route asks only for project membership.
  // A bounded array rather than t.Tuple: TypeBox writes a tuple as draft-7's
  // `items: [...]`, which the OpenAPI 3.0 schema object does not allow.
  permission: t.Optional(t.Array(t.String(), { minItems: 2, maxItems: 2 })),
});

export const ToolMetaListResponse = t.Array(ToolMetaResponse);

export const ToolEffectSchema = t.UnionEnum(['write', 'send', 'delete']);

const serverOrigin = t.String({
  description: "The server's address without its path and query, which can hold a token.",
});

const ToolDefinitionSnapshotResponse = t.Object({
  serverOrigin,
  description: t.String(),
  inputSchema: t.Any(),
});

const PendingToolDefinitionResponse = t.Object({
  serverOrigin,
  serverChanged: t.Boolean({
    description: 'Whether the address changed since the approval, its path and query included.',
  }),
  description: t.String(),
  inputSchema: t.Any(),
  definitionHash: t.String(),
});

// The tool catalog itself is served by the integrations catalog (kind 'tool').
export const AgentToolResponse = t.Object({
  id: t.Number(),
  teamId: t.Number(),
  toolKey: t.String(),
  // Null for a tool added with no credential: its integration needs none, or runs
  // without one on a keyless tier.
  credentialId: t.Nullable(t.Number()),
  integrationKey: t.String(),
  credentialLabel: t.Nullable(t.String()),
  label: t.String(),
  description: t.Nullable(t.String()),
  source: t.Nullable(
    t.String({ description: 'The extension that defines the tool; null for a catalog tool.' }),
  ),
  supported: t.Boolean({
    description:
      'False for a tool this instance does not have: no agent gets it until it does again.',
  }),
  definitionChanged: t.Boolean({
    description:
      'True when the definition of a custom MCP tool or the address of its server changed and needs re-approval before agents can use it.',
  }),
  approvedDefinition: t.Nullable(ToolDefinitionSnapshotResponse),
  pendingDefinition: t.Nullable(PendingToolDefinitionResponse),
  effect: t.Nullable(ToolEffectSchema, {
    description: 'What a call changes; null for a tool that only reads.',
  }),
  createdAt: t.String(),
});

export const AgentToolListResponse = t.Array(AgentToolResponse);

export const AgentToolPageResponse = pageResponse(AgentToolResponse);

export const agentToolListQuery = t.Object({
  search: t.Optional(
    t.String({
      maxLength: 200,
      description: 'Matches tool name, group or integration.',
    }),
  ),
  group: t.Optional(
    t.String({
      maxLength: 1000,
      description:
        'Comma-separated groups: an integration key, or ' +
        "the `source` of the team's own tools. Omit for all.",
    }),
  ),
  ...pageQueryFields,
});

export const createAgentToolBody = t.Object({
  toolKey: t.String({ minLength: 1 }),
  credentialId: t.Optional(
    t.Number({
      description:
        "Required unless the tool's integration needs no credential or can run without one (credentialOptional).",
    }),
  ),
});

export const approveAgentToolBody = t.Object({
  definitionHash: t.String({
    minLength: 1,
    maxLength: 128,
    description: 'Hash of the pending tool definition the user reviewed.',
  }),
});

export const setAgentToolsBody = t.Object({
  agentToolIds: t.Array(t.Number(), {
    description: 'Configured tool ids from list_configured_tools.',
  }),
});

export const McpServerToolsResponse = t.Object({
  credentialId: t.Number(),
  label: t.String(),
  tools: t.Array(
    t.Object({
      key: t.String(),
      name: t.String(),
      description: t.String(),
    }),
  ),
});

export const McpServerToolListResponse = t.Array(McpServerToolsResponse);
