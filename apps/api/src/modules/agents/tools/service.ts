import { db, agentTool, agentToolLink, integrationCredential, mcpServerTool } from '@repo/db';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import {
  getLockedTool,
  getTool,
  integrationDescriptors,
  MCP_SERVER_INTEGRATION_KEY,
  McpClient,
  mcpServerConfig,
  mcpToolDefinitionHash,
  type McpToolDefinition,
  type ToolConfig,
  type ToolEffect,
  type ToolFile,
} from '@repo/agent-tools';
import { iso, HttpError, rethrowDuplicate } from '#shared/lib';
import { decryptSecret } from '@repo/crypto';
import { viewFileBytes } from '#modules/chat-attachments/service';
import { holdToolCall } from '../approvals/gate';
import { errorMessage } from '../core/helpers/errors';
import { jsonSchemaInput } from '../core/runtime/tools/json-schema';
import {
  asInputSchema,
  findMcpServerTool,
  isMcpToolKey,
  lookupMcpServerTools,
  mcpRuntimeName,
  mcpToolName,
  searchMcpToolKeys,
  syncDiscoveredMcpTool,
  warnMcpServer,
} from '../integrations/mcp-tools';
import { getCredentialById } from '../integrations/service';
import { sourceKeyOf, toolSource, type SourceTool, type ToolCall } from './extension';

// Data access for configured tools, shared by every project the team owns. A
// configured tool binds a catalog tool (tool_key) to one integration_credential of the
// team, or to none when its integration needs no credential, or is a tool an extension
// defines (./extension.ts). The secret lives on the credential, so a row here carries no
// secret; the runtime decrypts the bound credential at call time. The list DTO names
// each row and adds its integration and its credential's label for display.

export interface ToolDefinitionSnapshot {
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface PendingToolDefinition extends ToolDefinitionSnapshot {
  definitionHash: string;
}

export interface AgentToolRow {
  id: number;
  teamId: number;
  toolKey: string;
  credentialId: number | null;
  integrationKey: string;
  credentialLabel: string | null;
  label: string;
  description: string | null;
  // The extension that defines it, null for a catalog tool.
  source: string | null;
  // False for a tool the instance does not have: its integration or its source is gone.
  supported: boolean;
  // True for a custom MCP tool whose definition or server address changed since approval.
  definitionChanged: boolean;
  approvedDefinition: ToolDefinitionSnapshot | null;
  pendingDefinition: PendingToolDefinition | null;
  // What a call of it changes, null for a tool that only reads.
  effect: ToolEffect | null;
  createdAt: string;
}

const dtoColumns = {
  id: agentTool.id,
  teamId: agentTool.teamId,
  toolKey: agentTool.toolKey,
  credentialId: agentTool.credentialId,
  definitionHash: agentTool.definitionHash,
  approvedDefinition: agentTool.approvedDefinition,
  credentialIntegrationKey: integrationCredential.integrationKey,
  credentialLabel: integrationCredential.label,
  createdAt: agentTool.createdAt,
};

type StoredRow = {
  id: number;
  teamId: number;
  toolKey: string;
  credentialId: number | null;
  definitionHash: string | null;
  approvedDefinition: unknown;
  credentialIntegrationKey: string | null;
  credentialLabel: string | null;
  createdAt: Date;
};

function parseDefinitionSnapshot(raw: unknown): ToolDefinitionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as { description?: unknown; inputSchema?: unknown };
  if (typeof obj.description !== 'string') return null;
  return {
    description: obj.description,
    inputSchema: asInputSchema(obj.inputSchema),
  };
}

// The tools a source defines among the rows of one team.
async function sourceTools(
  teamId: number,
  rows: { id: number; toolKey: string }[],
): Promise<Map<number, SourceTool>> {
  const source = toolSource();
  const own = source ? rows.filter((r) => sourceKeyOf(r.toolKey) === source.key) : [];
  if (!source || own.length === 0) return new Map();
  return source.tools(teamId, own);
}

// A row the catalog does not know and no source defines keeps its key as its name. A
// catalog tool bound to no credential takes its integration from the catalog. A tool of a
// locked integration is named by its listing, and no agent gets it.
async function describeRows(teamId: number, rows: StoredRow[]): Promise<AgentToolRow[]> {
  const [defined, mcpDiscovered] = await Promise.all([
    sourceTools(teamId, rows),
    lookupMcpServerTools(rows),
  ]);
  return rows.map(({ credentialIntegrationKey, definitionHash, approvedDefinition, ...row }) => {
    if (isMcpToolKey(row.toolKey)) {
      const name = mcpToolName(row.toolKey);
      const discovered =
        row.credentialId != null ? mcpDiscovered.get(`${row.credentialId}:${name}`) : undefined;
      const definitionChanged = !!discovered && definitionHash !== discovered.definitionHash;
      const approved = parseDefinitionSnapshot(approvedDefinition);
      return {
        ...row,
        integrationKey: credentialIntegrationKey ?? MCP_SERVER_INTEGRATION_KEY,
        label: discovered?.toolName ?? name,
        description: discovered?.description || null,
        source: null,
        supported:
          credentialIntegrationKey === MCP_SERVER_INTEGRATION_KEY &&
          !!discovered &&
          !definitionChanged,
        definitionChanged,
        approvedDefinition: definitionChanged ? approved : null,
        pendingDefinition:
          definitionChanged && discovered
            ? {
                description: discovered.description,
                inputSchema: discovered.inputSchema,
                definitionHash: discovered.definitionHash,
              }
            : null,
        effect: MCP_TOOL_EFFECT,
        createdAt: iso(row.createdAt),
      };
    }
    const running = getTool(row.toolKey);
    const catalog = running ?? getLockedTool(row.toolKey);
    const sourced = defined.get(row.id);
    return {
      ...row,
      integrationKey: credentialIntegrationKey ?? catalog?.integration.key ?? '',
      label: catalog?.tool.label ?? sourced?.label ?? row.toolKey,
      description: catalog?.tool.description ?? sourced?.description ?? null,
      source: catalog ? null : sourceKeyOf(row.toolKey),
      supported: !!running || !!sourced?.supported,
      definitionChanged: false,
      approvedDefinition: null,
      pendingDefinition: null,
      effect: running?.tool.effect ?? sourced?.effect ?? null,
      createdAt: iso(row.createdAt),
    };
  });
}

function selectTools() {
  return db
    .select(dtoColumns)
    .from(agentTool)
    .leftJoin(integrationCredential, eq(integrationCredential.id, agentTool.credentialId));
}

// Names are stored in the catalog, not in the table, so a search resolves to tool keys.
function toolKeysMatching(search: string): string[] {
  const q = search.toLowerCase();
  return integrationDescriptors().flatMap((i) =>
    i.tools
      .filter((tool) => [tool.label, tool.group, i.label].some((s) => s?.toLowerCase().includes(q)))
      .map((tool) => tool.key),
  );
}

// The tools of a group: an integration's catalog tools, or the tools a source defines.
function inGroup(group: string) {
  const integration = integrationDescriptors().find((i) => i.key === group);
  return or(
    inArray(agentTool.toolKey, integration?.tools.map((tool) => tool.key) ?? []),
    sql`starts_with(${agentTool.toolKey}, ${`${group}:`})`,
  );
}

// One page of the team's configured tools, newest first, with how many match in all.
export async function listAgentTools(
  teamId: number,
  window: { limit: number; offset: number },
  filter: { search?: string; groups?: string[] },
): Promise<{ items: AgentToolRow[]; total: number }> {
  const term = filter.search?.trim();
  const matching = term
    ? [
        ...toolKeysMatching(term),
        ...(await searchMcpToolKeys(teamId, term)),
        ...((await toolSource()?.search(teamId, term)) ?? []),
      ]
    : null;
  const where = and(
    eq(agentTool.teamId, teamId),
    matching ? inArray(agentTool.toolKey, matching) : undefined,
    filter.groups ? or(...filter.groups.map(inGroup)) : undefined,
  );
  const [rows, counted] = await Promise.all([
    selectTools()
      .where(where)
      .orderBy(desc(agentTool.createdAt), desc(agentTool.id))
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(agentTool)
      .where(where),
  ]);
  return { items: await describeRows(teamId, rows), total: counted[0]?.count ?? 0 };
}

// The whole list, by tool key. What the picker that enables tools on an agent and the
// dialog that adds one read.
export async function listAgentToolOptions(teamId: number): Promise<AgentToolRow[]> {
  const rows = await selectTools().where(eq(agentTool.teamId, teamId)).orderBy(agentTool.toolKey);
  return describeRows(teamId, rows);
}

async function getAgentToolById(id: number, teamId: number): Promise<AgentToolRow | null> {
  const rows = await selectTools().where(and(eq(agentTool.id, id), eq(agentTool.teamId, teamId)));
  return rows[0] ? (await describeRows(teamId, rows))[0] : null;
}

export interface NewAgentToolInput {
  toolKey: string;
  credentialId?: number;
}

export async function createAgentTool(
  teamId: number,
  input: NewAgentToolInput,
): Promise<AgentToolRow> {
  const credentialId = input.credentialId ?? null;
  let definitionHash: string | null = null;
  let approvedDefinition: ToolDefinitionSnapshot | null = null;
  if (isMcpToolKey(input.toolKey)) {
    if (credentialId === null) {
      throw new HttpError(400, 'This tool needs a Custom MCP server credential.');
    }
    const credential = await getCredentialById(credentialId, teamId);
    if (!credential) throw new HttpError(400, 'Credential not found');
    if (credential.integrationKey !== MCP_SERVER_INTEGRATION_KEY) {
      throw new HttpError(
        400,
        `This tool needs a Custom MCP server credential, not ${credential.integrationKey}.`,
      );
    }
    const toolName = mcpToolName(input.toolKey);
    const discovered = await findMcpServerTool(credentialId, toolName);
    if (!discovered) throw new HttpError(400, `Unknown MCP tool: ${toolName}`);
    definitionHash = discovered.definitionHash;
    approvedDefinition = {
      description: discovered.description,
      inputSchema: discovered.inputSchema,
    };
  } else {
    const tool = getTool(input.toolKey);
    if (!tool) throw new HttpError(400, `Unknown tool: ${input.toolKey}`);
    const { integration } = tool;
    if (credentialId === null) {
      if (integration.credentialSchema.length > 0 && !integration.credentialOptional) {
        throw new HttpError(400, `This tool needs a ${integration.label} credential.`);
      }
    } else if (integration.credentialSchema.length === 0) {
      throw new HttpError(400, `${integration.label} tools take no credential.`);
    } else {
      const credential = await getCredentialById(credentialId, teamId);
      if (!credential) throw new HttpError(400, 'Credential not found');
      if (credential.integrationKey !== integration.key) {
        throw new HttpError(
          400,
          `This tool needs a ${integration.label} credential, not ${credential.integrationKey}.`,
        );
      }
    }
  }
  try {
    const [row] = await db
      .insert(agentTool)
      .values({ teamId, toolKey: input.toolKey, credentialId, definitionHash, approvedDefinition })
      .returning({ id: agentTool.id });
    return (await getAgentToolById(row.id, teamId))!;
  } catch (err) {
    rethrowDuplicate(err, 'This tool on this credential');
    throw err;
  }
}

export async function approveAgentTool(
  id: number,
  teamId: number,
  expectedHash: string,
): Promise<AgentToolRow | null> {
  const found = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: agentTool.id,
        toolKey: agentTool.toolKey,
        credentialId: agentTool.credentialId,
      })
      .from(agentTool)
      .where(and(eq(agentTool.id, id), eq(agentTool.teamId, teamId)));
    if (!row) return false;
    if (!isMcpToolKey(row.toolKey) || row.credentialId == null) {
      throw new HttpError(400, 'Only custom MCP server tools can be approved');
    }
    const [discovered] = await tx
      .select({
        description: mcpServerTool.description,
        inputSchema: mcpServerTool.inputSchema,
        definitionHash: mcpServerTool.definitionHash,
      })
      .from(mcpServerTool)
      .where(
        and(
          eq(mcpServerTool.credentialId, row.credentialId),
          eq(mcpServerTool.toolName, mcpToolName(row.toolKey)),
        ),
      );
    if (!discovered) {
      throw new HttpError(400, 'Tool is no longer available on the MCP server');
    }
    if (discovered.definitionHash !== expectedHash) {
      throw new HttpError(
        409,
        'The tool definition changed again. Review the latest definition before approving.',
      );
    }
    await tx
      .update(agentTool)
      .set({
        definitionHash: discovered.definitionHash,
        approvedDefinition: {
          description: discovered.description,
          inputSchema: asInputSchema(discovered.inputSchema),
        },
      })
      .where(and(eq(agentTool.id, id), eq(agentTool.teamId, teamId)));
    return true;
  });
  return found ? getAgentToolById(id, teamId) : null;
}

export async function deleteAgentTool(id: number, teamId: number): Promise<boolean> {
  const deleted = await db
    .delete(agentTool)
    .where(and(eq(agentTool.id, id), eq(agentTool.teamId, teamId)))
    .returning({ id: agentTool.id });
  return deleted.length > 0;
}

// The configured tools enabled on an agent of the team, as DTOs (no secret). Used by the
// agent editor.
export async function listAgentToolLinks(agentId: number, teamId: number): Promise<AgentToolRow[]> {
  const rows = await db
    .select(dtoColumns)
    .from(agentToolLink)
    .innerJoin(agentTool, eq(agentTool.id, agentToolLink.agentToolId))
    .leftJoin(integrationCredential, eq(integrationCredential.id, agentTool.credentialId))
    .where(eq(agentToolLink.agentId, agentId))
    .orderBy(agentTool.toolKey);
  return describeRows(teamId, rows);
}

interface AgentToolForRunRow {
  id: number;
  toolKey: string;
  credentialId: number | null;
  definitionHash: string | null;
  credential: ToolConfig;
}

async function listAgentToolsForRunWithCredential(agentId: number): Promise<AgentToolForRunRow[]> {
  const rows = await db
    .select({
      id: agentTool.id,
      toolKey: agentTool.toolKey,
      credentialId: agentTool.credentialId,
      definitionHash: agentTool.definitionHash,
      ciphertext: integrationCredential.ciphertext,
      iv: integrationCredential.iv,
      authTag: integrationCredential.authTag,
    })
    .from(agentToolLink)
    .innerJoin(agentTool, eq(agentTool.id, agentToolLink.agentToolId))
    .leftJoin(integrationCredential, eq(integrationCredential.id, agentTool.credentialId))
    .where(eq(agentToolLink.agentId, agentId))
    .orderBy(agentTool.id);
  return rows.map(({ id, toolKey, credentialId, definitionHash, ciphertext, iv, authTag }) => ({
    id,
    toolKey,
    credentialId,
    definitionHash,
    credential:
      ciphertext && iv && authTag
        ? (JSON.parse(decryptSecret({ ciphertext, iv, authTag })) as ToolConfig)
        : {},
  }));
}

// The decrypted tools enabled on an agent: each tool's key and its bound credential.
// Not exposed over HTTP.
export async function listAgentToolsForRun(
  agentId: number,
): Promise<{ id: number; toolKey: string; credential: ToolConfig }[]> {
  const rows = await listAgentToolsForRunWithCredential(agentId);
  return rows.map(({ id, toolKey, credential }) => ({ id, toolKey, credential }));
}

// A configured tool an agent can call, with its credential bound. One with `images`
// answers as view_attachment does, with the images the model is shown as images. `run` stops a
// call a person has to approve first (approvals/gate.ts); `runApproved` carries it out.
export interface RunnableTool {
  id: number;
  name: string;
  description: string;
  inputSchema: z.ZodType;
  images?: boolean;
  // What a call changes; absent for a tool that only reads.
  effect?: ToolEffect;
  // The approved definition of a custom MCP tool, its server address included.
  definitionHash?: string;
  run: (input: Record<string, unknown>) => Promise<unknown>;
  runApproved: (input: Record<string, unknown>) => Promise<unknown>;
}

type Runnable = Omit<RunnableTool, 'run'> & {
  action: string;
  title: string;
};

const MAX_MCP_DESCRIPTION_CHARS = 4096;

// The api cannot tell which tools of an MCP server only read.
const MCP_TOOL_EFFECT: ToolEffect = 'write';

// Connects to each unique custom MCP server that the agent has enabled tools on and builds
// live Runnable entries for the matching tools. An unreachable server contributes no tools
// and does not fail the run.
async function loadMcpToolsForRun(
  mcpRows: (AgentToolForRunRow & { credentialId: number })[],
): Promise<Runnable[]> {
  if (mcpRows.length === 0) return [];
  const byServer = new Map<
    number,
    { credential: ToolConfig; rows: (AgentToolForRunRow & { credentialId: number })[] }
  >();
  for (const row of mcpRows) {
    const group = byServer.get(row.credentialId);
    if (group) group.rows.push(row);
    else byServer.set(row.credentialId, { credential: row.credential, rows: [row] });
  }

  const perServer = await Promise.all(
    [...byServer.entries()].map(async ([credentialId, { credential, rows }]) => {
      const server = mcpServerConfig(credential);
      const client = new McpClient(server);
      let liveTools: McpToolDefinition[];
      try {
        liveTools = await client.listTools();
      } catch (err) {
        warnMcpServer(
          `skipping unreachable server credential ${credentialId}: ${errorMessage(err, 'unknown error')}`,
        );
        return [] as Runnable[];
      }
      const byName = new Map(liveTools.map((t) => [t.name, t]));
      const out: Runnable[] = [];
      for (const row of rows) {
        const remoteName = mcpToolName(row.toolKey);
        const def = byName.get(remoteName);
        if (!def) continue;
        const liveHash = mcpToolDefinitionHash(server.url, def);
        if (!row.definitionHash || liveHash !== row.definitionHash) {
          warnMcpServer(
            `skipping tool "${def.name}" on credential ${credentialId}: definition changed`,
          );
          await syncDiscoveredMcpTool(credentialId, server.url, def).catch(() => {});
          continue;
        }
        out.push({
          id: row.id,
          action: row.toolKey,
          title: def.name,
          effect: MCP_TOOL_EFFECT,
          definitionHash: row.definitionHash,
          name: mcpRuntimeName(credentialId, def.name),
          description: def.description.slice(0, MAX_MCP_DESCRIPTION_CHARS) || def.name,
          inputSchema: jsonSchemaInput(def.inputSchema),
          runApproved: (input) => client.callTool(def.name, input),
        });
      }
      return out;
    }),
  );
  return perServer.flat();
}

// The tools enabled on an agent that the instance can run, for its runs and chat answers
// and for an external agent over MCP, with the run it works in or the MCP request it called
// them in. A tool enabled more than once, bound to different credentials, takes the
// configured tool's id after its name on each copy.
export async function agentToolSet(
  agent: { id: number; teamId: number },
  context: Pick<ToolCall, 'runId' | 'request'> = {},
): Promise<RunnableTool[]> {
  const rows = await listAgentToolsForRunWithCredential(agent.id);
  const defined = await sourceTools(agent.teamId, rows);
  const mcpRows = rows.filter(
    (r): r is AgentToolForRunRow & { credentialId: number } =>
      isMcpToolKey(r.toolKey) && r.credentialId != null,
  );
  const tools: Runnable[] = [];
  for (const row of rows) {
    if (isMcpToolKey(row.toolKey)) continue;
    const catalog = getTool(row.toolKey);
    const sourced = defined.get(row.id);
    const { id, toolKey: action } = row;
    if (catalog) {
      const { tool } = catalog;
      tools.push({
        id,
        action,
        title: tool.label,
        effect: tool.effect,
        name: tool.key,
        description: tool.description,
        inputSchema: tool.inputSchema,
        images: tool.returnsFile,
        runApproved: async (input) => {
          const result = await tool.execute(row.credential, input);
          return tool.returnsFile ? viewFileBytes(result as ToolFile) : result;
        },
      });
    } else if (sourced?.supported) {
      tools.push({
        id,
        action,
        title: sourced.label,
        effect: sourced.effect,
        name: sourced.name,
        description: sourced.description,
        inputSchema: sourced.inputSchema,
        runApproved: (input) =>
          sourced.execute(input, {
            ...context,
            agentId: agent.id,
            teamId: agent.teamId,
            credential: row.credential,
          }),
      });
    }
  }
  tools.push(...(await loadMcpToolsForRun(mcpRows)));
  const counts = new Map<string, number>();
  for (const tool of tools) counts.set(tool.name, (counts.get(tool.name) ?? 0) + 1);
  // A suffixed name can be one another tool has: the later of the two is left out.
  const used = new Set<string>();
  return tools.flatMap(({ action, title, ...tool }) => {
    const name = counts.get(tool.name)! > 1 ? `${tool.name}_${tool.id}` : tool.name;
    if (used.has(name)) return [];
    used.add(name);
    const run = async (input: Record<string, unknown>) => {
      await holdToolCall({
        agent,
        action,
        title,
        effect: tool.effect,
        tool: name,
        agentToolId: tool.id,
        toolDefinitionHash: tool.definitionHash,
        args: input,
      });
      return tool.runApproved(input);
    };
    return [{ ...tool, name, run }];
  });
}

// Unknown ids and ids from another team are ignored, not rejected.
export async function setAgentTools(
  agentId: number,
  teamId: number,
  agentToolIds: number[],
): Promise<void> {
  const unique = [...new Set(agentToolIds)];
  const valid =
    unique.length === 0
      ? []
      : (
          await db
            .select({ id: agentTool.id })
            .from(agentTool)
            .where(and(eq(agentTool.teamId, teamId), inArray(agentTool.id, unique)))
        ).map((r) => r.id);

  await db.transaction(async (tx) => {
    await tx.delete(agentToolLink).where(eq(agentToolLink.agentId, agentId));
    if (valid.length > 0) {
      await tx.insert(agentToolLink).values(valid.map((agentToolId) => ({ agentId, agentToolId })));
    }
  });
}
