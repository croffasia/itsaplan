import { createHash } from 'node:crypto';
import { pinnedFetch, ResponseTooLargeError, UrlNotAllowedError } from '@repo/net';
import type { ToolConfig } from '../../types';

export const MCP_PROTOCOL_VERSION = '2025-06-18';
export const MCP_DISCOVER_TIMEOUT_MS = 15_000;
export const MCP_CALL_TIMEOUT_MS = 30_000;
export const MCP_MAX_LIST_BYTES = 1 * 1024 * 1024;
export const MCP_MAX_CALL_BYTES = 512 * 1024;
export const MCP_MAX_RESULT_CHARS = 32_000;
export const MCP_MAX_TOOLS = 200;
export const MCP_MAX_PAGES = 10;

const MAX_TOOL_NAME_LEN = 200;
const MAX_TOOL_DESC_LEN = 4096;
const MAX_SCHEMA_DEPTH = 100;
const MAX_SESSION_ID_LEN = 512;
const MAX_PROTOCOL_VERSION_LEN = 64;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function mcpAddressNotAllowedMessage(reason: string): string {
  return `The MCP server address is not allowed (${reason}). A server on a private network has to be named in SSRF_ALLOWED_HOSTS on the instance.`;
}

export class McpHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerConfig {
  url: string;
  headers: Record<string, string>;
}

export interface McpRequestOptions {
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal;
}

export interface McpCallOptions extends McpRequestOptions {
  maxResultChars?: number;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string };
}

export function mcpServerConfig(credential: ToolConfig): McpServerConfig {
  const url = typeof credential.url === 'string' ? credential.url.trim() : '';
  const rawHeaders = credential.headers;
  const headers: Record<string, string> = {};
  if (rawHeaders && typeof rawHeaders === 'object' && !Array.isArray(rawHeaders)) {
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (typeof v === 'string') headers[k] = v;
    }
  }
  return { url, headers };
}

function parseSseJsonRpc(body: string, expectedId: number): JsonRpcResponse | null {
  const blocks = body.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        const payload = line.slice(5);
        dataLines.push(payload.startsWith(' ') ? payload.slice(1) : payload);
      }
    }
    if (dataLines.length === 0) continue;
    const raw = dataLines.join('\n').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        (parsed as JsonRpcResponse).id === expectedId
      ) {
        return parsed as JsonRpcResponse;
      }
    } catch {
      // Ignore non-JSON or unrelated SSE events.
    }
  }
  return null;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

// Deterministic SHA-256 over the server's address and a tool's name, description, and input
// schema. The address is part of it because another server can offer the same definition.
// Sorting object keys ensures the hash is invariant across JSONB round-trips in Postgres.
export function mcpToolDefinitionHash(url: string, tool: McpToolDefinition): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        url,
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      }),
    )
    .digest('hex');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSchema(raw: unknown): Record<string, unknown> {
  return isObject(raw) ? { type: 'object', ...raw } : { type: 'object', properties: {} };
}

// The shape MCP requires. The official client rejects a whole tool list for one schema without it.
function isToolSchema({ $schema, type, properties, required }: Record<string, unknown>): boolean {
  return (
    type === 'object' &&
    ($schema === undefined || typeof $schema === 'string') &&
    (properties === undefined || isObject(properties)) &&
    (required === undefined ||
      (Array.isArray(required) && required.every((name) => typeof name === 'string')))
  );
}

function isDeeperThan(value: unknown, levels: number): boolean {
  if (value === null || typeof value !== 'object') return false;
  return levels === 0 || Object.values(value).some((child) => isDeeperThan(child, levels - 1));
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const omitted = text.length - maxChars;
  return `${text.slice(0, maxChars)}\n... [truncated ${omitted} characters]`;
}

export function formatMcpCallResult(
  result: unknown,
  maxResultChars = MCP_MAX_RESULT_CHARS,
): unknown {
  if (!result || typeof result !== 'object') {
    return { content: truncateText(String(result ?? ''), maxResultChars) };
  }
  const obj = result as {
    content?: unknown;
    structuredContent?: unknown;
    isError?: boolean;
  };
  let text: string;
  if (Array.isArray(obj.content) && obj.content.length > 0) {
    text = obj.content
      .map((item) => {
        if (
          item &&
          typeof item === 'object' &&
          (item as { type?: unknown }).type === 'text' &&
          typeof (item as { text?: unknown }).text === 'string'
        ) {
          return (item as { text: string }).text;
        }
        return JSON.stringify(item);
      })
      .join('\n');
  } else if (obj.structuredContent !== undefined) {
    text = JSON.stringify(obj.structuredContent);
  } else {
    text = JSON.stringify(result);
  }
  const bounded = truncateText(text, maxResultChars);
  return obj.isError === true ? { error: bounded } : { content: bounded };
}

// Streamable HTTP MCP client. Every request goes through @repo/net pinnedFetch with
// explicit timeout and byte limits.
export class McpClient {
  private sessionId: string | null = null;
  private protocolVersion = MCP_PROTOCOL_VERSION;
  private initialized = false;
  private nextId = 1;

  constructor(private readonly config: McpServerConfig) {}

  private async post(
    method: string,
    params: Record<string, unknown> | undefined,
    isNotification: boolean,
    opts: McpRequestOptions,
  ): Promise<unknown> {
    if (!this.config.url) throw new Error('MCP server URL is not configured');
    const id = isNotification ? undefined : this.nextId++;
    const payload: Record<string, unknown> = { jsonrpc: '2.0', method };
    if (id !== undefined) payload.id = id;
    if (params !== undefined) payload.params = params;

    const headers: Record<string, string> = {
      ...this.config.headers,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': this.protocolVersion,
    };
    if (this.sessionId) headers['MCP-Session-Id'] = this.sessionId;

    let res: Response;
    try {
      res = await pinnedFetch(this.config.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        timeoutMs: opts.timeoutMs ?? MCP_DISCOVER_TIMEOUT_MS,
        maxBytes: opts.maxBytes ?? MCP_MAX_LIST_BYTES,
        signal: opts.signal,
      });
    } catch (err) {
      if (err instanceof UrlNotAllowedError) {
        throw new UrlNotAllowedError(mcpAddressNotAllowedMessage(err.message));
      }
      if (err instanceof ResponseTooLargeError) {
        throw new Error('MCP server response exceeded the size limit');
      }
      throw err;
    }

    const returnedSession = res.headers.get('mcp-session-id');
    if (
      returnedSession &&
      returnedSession.length <= MAX_SESSION_ID_LEN &&
      !/[\r\n]/.test(returnedSession)
    ) {
      this.sessionId = returnedSession;
    }

    if (!res.ok) {
      throw new McpHttpError(res.status, `MCP server returned HTTP ${res.status}`);
    }
    if (isNotification || res.status === 202 || res.status === 204) return undefined;

    const text = await res.text();
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    let envelope: JsonRpcResponse | null;
    if (contentType.includes('text/event-stream')) {
      envelope = parseSseJsonRpc(text, id!);
    } else {
      try {
        const parsed = JSON.parse(text) as unknown;
        envelope =
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as JsonRpcResponse)
            : null;
      } catch {
        throw new Error('MCP server returned invalid JSON');
      }
    }
    if (!envelope) {
      throw new Error('MCP server returned no JSON-RPC response');
    }
    if (envelope.error) {
      throw new Error(envelope.error.message || 'MCP server returned an error');
    }
    return envelope.result;
  }

  async initialize(opts: McpRequestOptions = {}): Promise<void> {
    if (this.initialized) return;
    const result = (await this.post(
      'initialize',
      {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'itsaplan', version: '1.0.0' },
      },
      false,
      opts,
    )) as { protocolVersion?: unknown } | undefined;

    if (typeof result?.protocolVersion === 'string') {
      const version = result.protocolVersion.trim();
      if (version && version.length <= MAX_PROTOCOL_VERSION_LEN && !/[\r\n]/.test(version)) {
        this.protocolVersion = version;
      }
    }
    this.initialized = true;
    try {
      await this.post('notifications/initialized', undefined, true, opts);
    } catch (err) {
      // Some minimal servers reject or ignore notifications; keep going unless SSRF blocked.
      if (err instanceof UrlNotAllowedError) throw err;
    }
  }

  async listTools(opts: McpRequestOptions = {}): Promise<McpToolDefinition[]> {
    await this.initialize(opts);
    const seen = new Set<string>();
    const tools: McpToolDefinition[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined;

    for (let page = 0; page < MCP_MAX_PAGES; page++) {
      const result = (await this.post('tools/list', cursor ? { cursor } : {}, false, opts)) as
        { tools?: unknown; nextCursor?: unknown } | undefined;

      const list = Array.isArray(result?.tools) ? result.tools : [];
      for (const entry of list) {
        if (tools.length >= MCP_MAX_TOOLS) break;
        if (!entry || typeof entry !== 'object') continue;
        const raw = entry as { name?: unknown; description?: unknown; inputSchema?: unknown };
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        if (!name || name.length > MAX_TOOL_NAME_LEN || hasControlChar(name) || seen.has(name)) {
          continue;
        }
        // Code that walks a schema recursively would overflow the stack.
        if (isDeeperThan(raw.inputSchema, MAX_SCHEMA_DEPTH)) continue;
        const inputSchema = normalizeSchema(raw.inputSchema);
        if (!isToolSchema(inputSchema)) continue;
        seen.add(name);
        // Postgres replaces a lone surrogate, and the stored text must hash like the live one.
        const description =
          typeof raw.description === 'string'
            ? Buffer.from(raw.description.slice(0, MAX_TOOL_DESC_LEN)).toString()
            : '';
        tools.push({ name, description, inputSchema });
      }

      if (tools.length >= MCP_MAX_TOOLS) break;
      const next =
        typeof result?.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
      if (!next || cursors.has(next)) break;
      cursors.add(next);
      cursor = next;
    }

    return tools;
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    opts: McpCallOptions = {},
  ): Promise<unknown> {
    const reqOpts: McpRequestOptions = {
      timeoutMs: opts.timeoutMs ?? MCP_CALL_TIMEOUT_MS,
      maxBytes: opts.maxBytes ?? MCP_MAX_CALL_BYTES,
      signal: opts.signal,
    };
    await this.initialize(reqOpts);
    try {
      const result = await this.post('tools/call', { name, arguments: args }, false, reqOpts);
      return formatMcpCallResult(result, opts.maxResultChars ?? MCP_MAX_RESULT_CHARS);
    } catch (err) {
      // Streamable HTTP spec: 404 on a stateful session means the session expired; re-initialize once.
      if (err instanceof McpHttpError && err.status === 404 && this.sessionId) {
        this.sessionId = null;
        this.initialized = false;
        await this.initialize(reqOpts);
        const result = await this.post('tools/call', { name, arguments: args }, false, reqOpts);
        return formatMcpCallResult(result, opts.maxResultChars ?? MCP_MAX_RESULT_CHARS);
      }
      throw err;
    }
  }
}
