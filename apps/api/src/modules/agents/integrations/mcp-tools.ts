import { db, integrationCredential, mcpServerTool } from '@repo/db';
import { and, asc, eq, ilike, inArray, or } from 'drizzle-orm';
import {
  MCP_SERVER_INTEGRATION_KEY,
  McpClient,
  mcpServerConfig,
  mcpToolDefinitionHash,
  type McpToolDefinition,
  type ToolConfig,
} from '@repo/agent-tools';
import { UrlNotAllowedError } from '@repo/net';
import { HttpError, likePattern } from '#shared/lib';
import { errorMessage } from '../core/helpers/errors';

const MCP_TOOL_PREFIX = `${MCP_SERVER_INTEGRATION_KEY}:`;
const MAX_RUNTIME_NAME_LEN = 56;

export function mcpToolKey(toolName: string): string {
  return `${MCP_TOOL_PREFIX}${toolName}`;
}

export function isMcpToolKey(toolKey: string): boolean {
  return toolKey.startsWith(MCP_TOOL_PREFIX) && toolKey.length > MCP_TOOL_PREFIX.length;
}

export function mcpToolName(toolKey: string): string {
  return toolKey.slice(MCP_TOOL_PREFIX.length);
}

// Prefixed with `mcp_<credentialId>_` so a remote tool can never collide with a built-in
// tool name or another MCP server's tool, and stays within provider tool-name rules.
export function mcpRuntimeName(credentialId: number, toolName: string): string {
  const sanitized =
    toolName
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'tool';
  const prefix = `mcp_${credentialId}_`;
  const maxSuffix = Math.max(1, MAX_RUNTIME_NAME_LEN - prefix.length);
  return `${prefix}${sanitized.slice(0, maxSuffix)}`;
}

export interface DiscoveredMcpTool {
  key: string;
  name: string;
  description: string;
}

export interface TeamMcpServerTools {
  credentialId: number;
  label: string;
  tools: DiscoveredMcpTool[];
}

async function replaceMcpServerTools(
  credentialId: number,
  tools: McpToolDefinition[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(mcpServerTool).where(eq(mcpServerTool.credentialId, credentialId));
    if (tools.length > 0) {
      await tx.insert(mcpServerTool).values(
        tools.map((tool) => ({
          credentialId,
          toolName: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      );
    }
  });
}

// An error may quote the server's text, whose line break would start a forged log line. CodeQL
// takes this exact replace as the sanitizer.
export function warnMcpServer(message: string): void {
  console.warn(`[mcp-server] ${message}`.replace(/\n|\r/g, ''));
}

// Best-effort discovery on credential save. Never throws so a transient server outage
// does not block saving the credential.
export async function syncMcpServerToolsBestEffort(
  credentialId: number,
  config: ToolConfig,
): Promise<void> {
  try {
    const server = mcpServerConfig(config);
    const tools = await new McpClient(server).listTools();
    await replaceMcpServerTools(credentialId, tools);
  } catch (err) {
    warnMcpServer(
      `initial tool discovery failed for credential ${credentialId}: ${errorMessage(err, 'unknown error')}`,
    );
  }
}

export async function discoverMcpServerTools(
  credentialId: number,
  config: ToolConfig,
): Promise<DiscoveredMcpTool[]> {
  const server = mcpServerConfig(config);
  let tools: McpToolDefinition[];
  try {
    tools = await new McpClient(server).listTools();
  } catch (err) {
    if (err instanceof UrlNotAllowedError) throw new HttpError(400, err.message);
    throw new HttpError(502, errorMessage(err, 'Could not reach MCP server'));
  }
  await replaceMcpServerTools(credentialId, tools);
  return tools.map((tool) => ({
    key: mcpToolKey(tool.name),
    name: tool.name,
    description: tool.description,
  }));
}

export async function listTeamMcpServerTools(teamId: number): Promise<TeamMcpServerTools[]> {
  const servers = await db
    .select({
      id: integrationCredential.id,
      label: integrationCredential.label,
    })
    .from(integrationCredential)
    .where(
      and(
        eq(integrationCredential.teamId, teamId),
        eq(integrationCredential.integrationKey, MCP_SERVER_INTEGRATION_KEY),
      ),
    )
    .orderBy(asc(integrationCredential.id));

  if (servers.length === 0) return [];
  const ids = servers.map((s) => s.id);
  const rows = await db
    .select({
      credentialId: mcpServerTool.credentialId,
      toolName: mcpServerTool.toolName,
      description: mcpServerTool.description,
    })
    .from(mcpServerTool)
    .where(inArray(mcpServerTool.credentialId, ids))
    .orderBy(asc(mcpServerTool.toolName));

  const byCred = new Map<number, DiscoveredMcpTool[]>();
  for (const row of rows) {
    const list = byCred.get(row.credentialId) ?? [];
    list.push({
      key: mcpToolKey(row.toolName),
      name: row.toolName,
      description: row.description,
    });
    byCred.set(row.credentialId, list);
  }

  return servers.map((server) => ({
    credentialId: server.id,
    label: server.label?.trim() || `MCP Server #${server.id}`,
    tools: byCred.get(server.id) ?? [],
  }));
}

export async function syncDiscoveredMcpTool(
  credentialId: number,
  tool: McpToolDefinition,
): Promise<void> {
  await db
    .insert(mcpServerTool)
    .values({
      credentialId,
      toolName: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })
    .onConflictDoUpdate({
      target: [mcpServerTool.credentialId, mcpServerTool.toolName],
      set: {
        description: tool.description,
        inputSchema: tool.inputSchema,
        discoveredAt: new Date(),
      },
    });
}

export interface StoredMcpServerTool {
  toolName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  serverUrl: string;
  definitionHash: string;
}

export function asInputSchema(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function selectStoredTools() {
  return db
    .select({
      credentialId: mcpServerTool.credentialId,
      toolName: mcpServerTool.toolName,
      description: mcpServerTool.description,
      inputSchema: mcpServerTool.inputSchema,
      credential: integrationCredential.redacted,
    })
    .from(mcpServerTool)
    .innerJoin(integrationCredential, eq(integrationCredential.id, mcpServerTool.credentialId));
}

// Hashed with the server's address as it is now, so a person approves the address they are shown.
function storedTool(
  row: Awaited<ReturnType<typeof selectStoredTools>>[number],
): StoredMcpServerTool {
  const { toolName, description } = row;
  const inputSchema = asInputSchema(row.inputSchema);
  const serverUrl = mcpServerConfig(row.credential as ToolConfig).url;
  const definitionHash = mcpToolDefinitionHash(serverUrl, {
    name: toolName,
    description,
    inputSchema,
  });
  return { toolName, description, inputSchema, serverUrl, definitionHash };
}

export async function findMcpServerTool(
  credentialId: number,
  toolName: string,
): Promise<StoredMcpServerTool | null> {
  const [row] = await selectStoredTools().where(
    and(eq(mcpServerTool.credentialId, credentialId), eq(mcpServerTool.toolName, toolName)),
  );
  return row ? storedTool(row) : null;
}

export async function lookupMcpServerTools(
  rows: { credentialId: number | null; toolKey: string }[],
): Promise<Map<string, StoredMcpServerTool>> {
  const credentialIds = [
    ...new Set(
      rows
        .filter((r) => isMcpToolKey(r.toolKey) && r.credentialId != null)
        .map((r) => r.credentialId!),
    ),
  ];
  if (credentialIds.length === 0) return new Map();

  const discovered = await selectStoredTools().where(
    inArray(mcpServerTool.credentialId, credentialIds),
  );
  return new Map(discovered.map((row) => [`${row.credentialId}:${row.toolName}`, storedTool(row)]));
}

export async function searchMcpToolKeys(teamId: number, search: string): Promise<string[]> {
  const pattern = likePattern(search);
  const matchesIntegration = 'custom mcp server'.includes(search.toLowerCase());
  const rows = await db
    .select({ toolName: mcpServerTool.toolName })
    .from(mcpServerTool)
    .innerJoin(integrationCredential, eq(integrationCredential.id, mcpServerTool.credentialId))
    .where(
      and(
        eq(integrationCredential.teamId, teamId),
        eq(integrationCredential.integrationKey, MCP_SERVER_INTEGRATION_KEY),
        matchesIntegration
          ? undefined
          : or(
              ilike(mcpServerTool.toolName, pattern),
              ilike(mcpServerTool.description, pattern),
              ilike(integrationCredential.label, pattern),
            ),
      ),
    );
  return [...new Set(rows.map((r) => mcpToolKey(r.toolName)))];
}
