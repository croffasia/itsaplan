import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

// A field of an integration's credential form (from the catalog). `type` "secret"
// marks a value stored encrypted and shown masked.
export interface ConfigField {
  key: string;
  label: string;
  type: 'string' | 'secret' | 'url' | 'number' | 'boolean' | 'headers';
  required: boolean;
  placeholder?: string;
  help?: string;
  group?: string;
}

// 'llm' is an AI provider (its models an agent runs on, no tools); 'tool' is a tool
// integration whose `tools` are configured on a credential; 'service' is an address and a
// key a team's own tools send requests to (no tools).
export type IntegrationKind = 'llm' | 'tool' | 'service';

// An integration the team can store a credential for (server-side catalog).
export interface IntegrationMeta {
  key: string;
  label: string;
  kind: IntegrationKind;
  // What the service is, in one sentence. Only tool integrations carry one.
  description?: string;
  // A brand mark: one SVG path in a 24×24 box, filled with `color` or the text color.
  // Only tool integrations carry one.
  icon?: { path: string; color?: string };
  website?: string;
  credentialSchema: ConfigField[];
  // Its tools also run with no credential, on the service's keyless tier.
  credentialOptional?: boolean;
  requiresLabel?: boolean;
  tools: {
    key: string;
    label: string;
    description: string;
    scopes?: string[];
    // The section the tool is listed under in its integration.
    group?: string;
  }[];
  // Groups of its tools the add-tool dialog lists as entries of their own, each on the
  // integration's credential.
  groups?: { name: string; description?: string; icon?: IntegrationMeta['icon'] }[];
  // Listed first in the add-tool dialog, with a star.
  recommended?: boolean;
  // Another edition runs it: nothing of it can be added here.
  locked?: boolean;
}

// A model an LLM provider offers, from the models.dev registry.
export interface ProviderModel {
  id: string;
  name: string;
}

// A stored integration credential. `redacted` mirrors the stored credential with
// secret fields masked; the real secrets are never returned.
export interface IntegrationCredential {
  id: number;
  teamId: number;
  integrationKey: string;
  label: string | null;
  redacted: Record<string, unknown>;
  createdAt: string;
}

// A connected integration as a picker option: what it is and what it is called,
// with none of the credential fields the admin list carries.
export interface IntegrationOption {
  id: number;
  integrationKey: string;
  kind: IntegrationKind;
  label: string | null;
}

export interface CredentialListParams extends PageParams {
  search?: string;
  // Every kind when left out.
  kinds?: IntegrationKind[];
}

export interface NewCredentialInput {
  integrationKey: string;
  label?: string | null;
  credential: Record<string, unknown>;
}

// What the service said about a credential: "rejected" is a clear refusal, "unavailable" a
// check that got no clear answer, "unknown" a credential that cannot be checked from here.
export type CredentialCheck = 'valid' | 'rejected' | 'unavailable' | 'unknown';

export interface CredentialPatch {
  label?: string | null;
  // Only the fields being changed. Secret fields left out keep their stored value.
  credential?: Record<string, unknown>;
}

// Integrations: the team's stored credentials for LLM providers and tool
// integrations, shared by every project it owns. The secret is write-only —
// responses carry only a redacted view.
export const listIntegrationCatalog = (teamId: number) =>
  request<IntegrationMeta[]>(`/teams/${teamId}/integrations/catalog`);

export const listIntegrationModels = (teamId: number, provider: string) =>
  request<ProviderModel[]>(`/teams/${teamId}/integrations/models/${encodeURIComponent(provider)}`);

export const listCredentials = (teamId: number, params: CredentialListParams) =>
  request<Page<IntegrationCredential>>(
    `/teams/${teamId}/integrations${pageQuery(params, {
      search: params.search,
      kind: params.kinds?.join(','),
    })}`,
  );

export const listIntegrationOptions = (teamId: number, kind?: IntegrationKind) =>
  request<IntegrationOption[]>(
    `/teams/${teamId}/integrations/options${kind ? `?kind=${kind}` : ''}`,
  );

export const createCredential = (teamId: number, input: NewCredentialInput) =>
  request<IntegrationCredential>(`/teams/${teamId}/integrations`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

// Asks the service about a new credential, without storing it.
export const checkNewCredential = (
  teamId: number,
  input: Pick<NewCredentialInput, 'integrationKey' | 'credential'>,
) =>
  request<{ result: CredentialCheck }>(`/teams/${teamId}/integrations/check`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

// Asks the service about a stored credential with `credential` over it, without storing
// it. Secret fields left out are the stored ones.
export const checkStoredCredential = (
  teamId: number,
  credentialId: number,
  credential: Record<string, unknown>,
) =>
  request<{ result: CredentialCheck }>(`/teams/${teamId}/integrations/${credentialId}/check`, {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });

export const updateCredential = (teamId: number, credentialId: number, patch: CredentialPatch) =>
  request<IntegrationCredential>(`/teams/${teamId}/integrations/${credentialId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteCredential = (teamId: number, credentialId: number) =>
  request<void>(`/teams/${teamId}/integrations/${credentialId}`, { method: 'DELETE' });

export interface DiscoveredMcpTool {
  key: string;
  name: string;
  description: string;
}

export interface McpServerRefreshResult {
  credentialId: number;
  tools: DiscoveredMcpTool[];
}

export const refreshMcpServerTools = (teamId: number, credentialId: number) =>
  request<McpServerRefreshResult>(
    `/teams/${teamId}/integrations/${credentialId}/mcp-tools/refresh`,
    { method: 'POST' },
  );
