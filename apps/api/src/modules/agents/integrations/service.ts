import { db, integrationCredential } from '@repo/db';
import { and, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import {
  coerceConfig,
  MCP_SERVER_INTEGRATION_KEY,
  mcpAddressNotAllowedMessage,
  redactConfig,
  ToolConfigError,
  type CredentialCheck,
  type ToolConfig,
  type ConfigField,
} from '@repo/agent-tools';
import { assertPublicHttpUrl, UrlNotAllowedError } from '@repo/net';
import { iso, HttpError, likePattern } from '#shared/lib';
import { encryptSecret, decryptSecret } from '@repo/crypto';
import {
  credentialSchemaFor,
  findIntegration,
  integrationCatalog,
  integrationKind,
  type UnifiedIntegration,
} from './catalog';
import { checkCredential } from './credential-check';
import {
  discoverMcpServerTools,
  syncMcpServerToolsBestEffort,
  type DiscoveredMcpTool,
} from './mcp-tools';
import { assertModelAddress } from './model-address';

// Data access for integration credentials. They belong to the team, so a
// project-scoped caller resolves its team id first. The full credential object is
// encrypted at rest (AES-256-GCM) as one JSON blob; `redacted` holds the same object
// with secret fields masked, in plaintext, for a masked display. The plaintext
// credential is only read by the runtime through getCredentialSecret, never returned
// over HTTP.

export interface CredentialRow {
  id: number;
  teamId: number;
  integrationKey: string;
  label: string | null;
  redacted: Record<string, unknown>;
  createdAt: string;
}

const dtoColumns = {
  id: integrationCredential.id,
  teamId: integrationCredential.teamId,
  integrationKey: integrationCredential.integrationKey,
  label: integrationCredential.label,
  redacted: integrationCredential.redacted,
  createdAt: integrationCredential.createdAt,
};

function mapRow(row: {
  id: number;
  teamId: number;
  integrationKey: string;
  label: string | null;
  redacted: unknown;
  createdAt: Date;
}): CredentialRow {
  return {
    id: row.id,
    teamId: row.teamId,
    integrationKey: row.integrationKey,
    label: row.label,
    redacted:
      row.redacted && typeof row.redacted === 'object'
        ? (row.redacted as Record<string, unknown>)
        : {},
    createdAt: iso(row.createdAt),
  };
}

// Validates a submitted credential against a schema, mapping the package's validation
// error to a 400.
function coerce(fields: ConfigField[], input: unknown): ToolConfig {
  try {
    return coerceConfig(fields, input);
  } catch (err) {
    if (err instanceof ToolConfigError) throw new HttpError(400, err.message);
    throw err;
  }
}

// Integration names and kinds are stored in the catalog, not in the table, so a filter
// on them resolves to integration keys.
function integrationKeys(match: (integration: UnifiedIntegration) => boolean): string[] {
  return integrationCatalog()
    .filter(match)
    .map((integration) => integration.key);
}

// One page of the team's credentials, by integration key, with how many match in all.
// The search also matches the stored key, so a credential of an integration the
// catalog no longer carries is still found.
export async function listCredentials(
  teamId: number,
  window: { limit: number; offset: number },
  filter: { search?: string; kinds?: string[] },
): Promise<{ items: CredentialRow[]; total: number }> {
  const { kinds } = filter;
  const term = filter.search?.trim().toLowerCase();
  const where = and(
    eq(integrationCredential.teamId, teamId),
    kinds
      ? inArray(
          integrationCredential.integrationKey,
          integrationKeys((i) => kinds.includes(i.kind)),
        )
      : undefined,
    term
      ? or(
          inArray(
            integrationCredential.integrationKey,
            integrationKeys((i) => i.label.toLowerCase().includes(term)),
          ),
          ilike(integrationCredential.integrationKey, likePattern(term)),
          ilike(integrationCredential.label, likePattern(term)),
        )
      : undefined,
  );
  const [rows, counted] = await Promise.all([
    db
      .select(dtoColumns)
      .from(integrationCredential)
      .where(where)
      .orderBy(integrationCredential.integrationKey)
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(integrationCredential)
      .where(where),
  ]);
  return { items: rows.map(mapRow), total: counted[0]?.count ?? 0 };
}

// Every credential of the team, by integration key. What the options route narrows
// into picker entries.
export async function listAllCredentials(teamId: number): Promise<CredentialRow[]> {
  const rows = await db
    .select(dtoColumns)
    .from(integrationCredential)
    .where(eq(integrationCredential.teamId, teamId))
    .orderBy(integrationCredential.integrationKey);
  return rows.map(mapRow);
}

export async function getCredentialById(id: number, teamId: number): Promise<CredentialRow | null> {
  const rows = await db
    .select(dtoColumns)
    .from(integrationCredential)
    .where(and(eq(integrationCredential.id, id), eq(integrationCredential.teamId, teamId)));
  return rows[0] ? mapRow(rows[0]) : null;
}

// The stored credential and the iv it was encrypted with. Every write draws a new iv, so
// the iv also tells whether the row changed since it was read.
async function decrypt(
  id: number,
  teamId: number,
): Promise<{ config: ToolConfig; iv: string } | null> {
  const rows = await db
    .select({
      ciphertext: integrationCredential.ciphertext,
      iv: integrationCredential.iv,
      authTag: integrationCredential.authTag,
    })
    .from(integrationCredential)
    .where(and(eq(integrationCredential.id, id), eq(integrationCredential.teamId, teamId)));
  const row = rows[0];
  if (!row) return null;
  return { config: JSON.parse(decryptSecret(row)) as ToolConfig, iv: row.iv };
}

export interface NewCredentialInput {
  integrationKey: string;
  label?: string | null;
  credential: Record<string, unknown>;
}

async function assertMcpUrl(rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = await assertPublicHttpUrl(rawUrl);
  } catch (err) {
    if (err instanceof UrlNotAllowedError) {
      throw new HttpError(400, mcpAddressNotAllowedMessage(err.message));
    }
    throw err;
  }
  if (url.username || url.password) {
    throw new HttpError(400, 'URL must not include embedded credentials; use Headers instead.');
  }
}

// A credential its service refuses is not stored. Any other answer, none included, lets
// it through, so an outage of the service never blocks saving.
async function assertAccepted(
  integrationKey: string,
  config: ToolConfig,
): Promise<CredentialCheck> {
  if (integrationKind(integrationKey) === 'llm') await assertModelAddress(integrationKey, config);
  if (integrationKey === MCP_SERVER_INTEGRATION_KEY) {
    await assertMcpUrl(String(config.url ?? ''));
  }
  const check = await checkCredential(integrationKey, config);
  if (check !== 'rejected') return check;
  const label = findIntegration(integrationKey)?.label ?? integrationKey;
  throw new HttpError(400, `${label} rejected this credential. Check it and try again.`);
}

// A new credential's schema and its coerced fields. An unknown integration, or one that
// needs no credential, is refused.
function newConfig(
  integrationKey: string,
  credential: Record<string, unknown>,
): { schema: ConfigField[]; config: ToolConfig } {
  const schema = credentialSchemaFor(integrationKey);
  if (!schema) throw new HttpError(400, `Unknown integration: ${integrationKey}`);
  if (schema.length === 0) {
    throw new HttpError(400, `The ${integrationKey} integration needs no credential.`);
  }
  return { schema, config: coerce(schema, credential) };
}

function assertRequiredLabel(integrationKey: string, label: string | null | undefined): void {
  if (findIntegration(integrationKey)?.requiresLabel && !label?.trim()) {
    throw new HttpError(400, 'Name is required');
  }
}

export async function createCredential(
  teamId: number,
  input: NewCredentialInput,
): Promise<CredentialRow> {
  const { schema, config } = newConfig(input.integrationKey, input.credential);
  assertRequiredLabel(input.integrationKey, input.label);
  const check = await assertAccepted(input.integrationKey, config);
  const enc = encryptSecret(JSON.stringify(config));
  const [row] = await db
    .insert(integrationCredential)
    .values({
      teamId,
      integrationKey: input.integrationKey,
      label: input.label?.trim() || null,
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      authTag: enc.authTag,
      redacted: redactConfig(schema, config),
    })
    .returning(dtoColumns);
  if (input.integrationKey === MCP_SERVER_INTEGRATION_KEY && check === 'valid') {
    await syncMcpServerToolsBestEffort(row.id, config);
  }
  return mapRow(row);
}

export interface CredentialPatch {
  label?: string | null;
  // Only the fields being changed. Secret fields left out keep their stored value.
  credential?: Record<string, unknown>;
}

function storedHeadersOf(value: unknown): Record<string, string> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, string>)
    : {};
}

// The tools use a credential's secrets where its url fields say: the address they are
// sent to, or the mailbox they sign in to. A new value has to come with the secrets, or
// someone who may edit them but never read them could send them to a host of their own.
function assertSecretsResent(
  fields: ConfigField[],
  current: ToolConfig,
  patch: Record<string, unknown>,
): void {
  const moved = fields.some(
    (f) =>
      f.type === 'url' &&
      f.key in patch &&
      String(patch[f.key] ?? '') !== String(current[f.key] ?? ''),
  );
  if (!moved) return;
  const missing: ConfigField[] = [];
  for (const f of fields) {
    if (f.type === 'secret' && f.key in current && !patch[f.key]) {
      missing.push(f);
    } else if (f.type === 'headers') {
      const existing = storedHeadersOf(current[f.key]);
      if (Object.keys(existing).length === 0) continue;
      if (!(f.key in patch)) {
        missing.push(f);
        continue;
      }
      const next = patch[f.key];
      if (next && typeof next === 'object' && !Array.isArray(next)) {
        const keepsStored = Object.entries(next as Record<string, unknown>).some(
          ([k, v]) => v === '' && k.trim() in existing,
        );
        if (keepsStored) missing.push(f);
      }
    }
  }
  if (missing.length > 0) {
    throw new HttpError(
      400,
      `Enter ${missing.map((f) => f.label).join(', ')} again to change the address`,
    );
  }
}

function mergeHeaderPatch(current: Record<string, string>, rawPatch: unknown): unknown {
  if (rawPatch === '' || rawPatch === null) return {};
  if (!rawPatch || typeof rawPatch !== 'object' || Array.isArray(rawPatch)) return rawPatch;
  const out: Record<string, unknown> = {};
  for (const [rawKey, rawVal] of Object.entries(rawPatch as Record<string, unknown>)) {
    const key = rawKey.trim();
    if (rawVal === '' && key in current) {
      out[key] = current[key];
    } else {
      out[rawKey] = rawVal;
    }
  }
  return out;
}

// The stored credential with the changed fields over it, so unchanged secrets (left out
// by the form) are kept, re-validated as a whole. Null when the credential is gone.
async function mergedConfig(
  id: number,
  teamId: number,
  schema: ConfigField[],
  patch: Record<string, unknown>,
): Promise<{ config: ToolConfig; iv: string } | null> {
  const current = await decrypt(id, teamId);
  if (!current) return null;
  assertSecretsResent(schema, current.config, patch);
  const combined: Record<string, unknown> = { ...current.config, ...patch };
  for (const field of schema) {
    if (field.type === 'headers' && field.key in patch) {
      combined[field.key] = mergeHeaderPatch(
        storedHeadersOf(current.config[field.key]),
        patch[field.key],
      );
    }
  }
  return { config: coerce(schema, combined), iv: current.iv };
}

export async function updateCredential(
  id: number,
  teamId: number,
  patch: CredentialPatch,
): Promise<CredentialRow | null> {
  const existing = await getCredentialById(id, teamId);
  if (!existing) return null;
  const schema = credentialSchemaFor(existing.integrationKey);
  if (!schema) throw new HttpError(400, `Unknown integration: ${existing.integrationKey}`);

  const set: Partial<typeof integrationCredential.$inferInsert> = {};
  if (patch.label !== undefined) {
    assertRequiredLabel(existing.integrationKey, patch.label);
    set.label = patch.label?.trim() || null;
  }

  let updatedMcpConfig: ToolConfig | null = null;
  let updatedCheck: CredentialCheck | null = null;
  let unchanged: SQL | undefined;
  if (patch.credential !== undefined) {
    const merged = await mergedConfig(id, teamId, schema, patch.credential);
    if (!merged) return null;
    updatedCheck = await assertAccepted(existing.integrationKey, merged.config);
    const enc = encryptSecret(JSON.stringify(merged.config));
    set.ciphertext = enc.ciphertext;
    set.iv = enc.iv;
    set.authTag = enc.authTag;
    set.redacted = redactConfig(schema, merged.config);
    // The merge carries every stored field, so writing it over a save made since the read
    // would put back what that save replaced, such as a rotated token.
    unchanged = eq(integrationCredential.iv, merged.iv);
    if (existing.integrationKey === MCP_SERVER_INTEGRATION_KEY) updatedMcpConfig = merged.config;
  }

  if (Object.keys(set).length > 0) {
    const updated = await db
      .update(integrationCredential)
      .set(set)
      .where(
        and(eq(integrationCredential.id, id), eq(integrationCredential.teamId, teamId), unchanged),
      )
      .returning({ id: integrationCredential.id });
    if (updated.length === 0 && unchanged && (await getCredentialById(id, teamId))) {
      throw new HttpError(409, 'The credential was changed by another save. Try again.');
    }
  }
  if (updatedMcpConfig && updatedCheck === 'valid') {
    await syncMcpServerToolsBestEffort(id, updatedMcpConfig);
  }
  return getCredentialById(id, teamId);
}

export async function refreshMcpTools(
  id: number,
  teamId: number,
): Promise<{ credentialId: number; tools: DiscoveredMcpTool[] } | null> {
  const existing = await getCredentialById(id, teamId);
  if (!existing) return null;
  if (existing.integrationKey !== MCP_SERVER_INTEGRATION_KEY) {
    throw new HttpError(400, 'Credential is not a custom MCP server');
  }
  const config = (await decrypt(id, teamId))?.config ?? {};
  const tools = await discoverMcpServerTools(id, config);
  return { credentialId: id, tools };
}

// Asks the service whether it would accept a new credential, without storing it.
export async function checkNewCredential(input: {
  integrationKey: string;
  credential: Record<string, unknown>;
}): Promise<CredentialCheck> {
  const { config } = newConfig(input.integrationKey, input.credential);
  if (input.integrationKey === MCP_SERVER_INTEGRATION_KEY) {
    await assertMcpUrl(String(config.url ?? ''));
  }
  return checkCredential(input.integrationKey, config);
}

// Asks the service about a stored credential with the changed fields over it, without
// storing them. Null when the team holds no such credential.
export async function checkStoredCredential(
  id: number,
  teamId: number,
  credential: Record<string, unknown>,
): Promise<CredentialCheck | null> {
  const existing = await getCredentialById(id, teamId);
  if (!existing) return null;
  const schema = credentialSchemaFor(existing.integrationKey);
  if (!schema) throw new HttpError(400, `Unknown integration: ${existing.integrationKey}`);
  const merged = await mergedConfig(id, teamId, schema, credential);
  if (!merged) return null;
  if (existing.integrationKey === MCP_SERVER_INTEGRATION_KEY) {
    await assertMcpUrl(String(merged.config.url ?? ''));
  }
  return checkCredential(existing.integrationKey, merged.config);
}

export async function deleteCredential(id: number, teamId: number): Promise<boolean> {
  const existing = await getCredentialById(id, teamId);
  if (!existing) return false;
  await db
    .delete(integrationCredential)
    .where(and(eq(integrationCredential.id, id), eq(integrationCredential.teamId, teamId)));
  return true;
}

// The decrypted credential for the runtime: its integration key and config. Not
// exposed over HTTP. Returns null when the credential does not exist in the team.
export async function getCredentialSecret(
  id: number,
  teamId: number,
): Promise<{ integrationKey: string; config: ToolConfig } | null> {
  const existing = await getCredentialById(id, teamId);
  if (!existing) return null;
  const config = (await decrypt(id, teamId))?.config ?? {};
  return { integrationKey: existing.integrationKey, config };
}
