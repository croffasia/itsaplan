import { afterEach, describe, expect, it } from 'bun:test';
import { UrlNotAllowedError } from '@repo/net';
import { coerceConfig, redactConfig } from '../../../registry';
import { ToolConfigError } from '../../../errors';
import { McpClient, mcpServer, mcpToolDefinitionHash } from '../index';
import { verifyMcpServer } from '../verify';

function withEnv(env: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(env)) {
    saved[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  return fn().finally(() => {
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
}

describe('mcp_server credential schema', () => {
  it('coerces url and optional headers, and redacts only header names', () => {
    const config = coerceConfig(mcpServer.credentialSchema, {
      url: 'https://mcp.example.com/mcp',
      headers: {
        Authorization: 'Bearer super-secret-token-9999',
        'X-Api-Key': 'key-1234',
      },
    });
    expect(config).toEqual({
      url: 'https://mcp.example.com/mcp',
      headers: {
        Authorization: 'Bearer super-secret-token-9999',
        'X-Api-Key': 'key-1234',
      },
    });

    const redacted = redactConfig(mcpServer.credentialSchema, config);
    expect(redacted).toEqual({
      url: 'https://mcp.example.com/mcp',
      headers: ['Authorization', 'X-Api-Key'],
    });
    expect(JSON.stringify(redacted)).not.toContain('9999');
    expect(JSON.stringify(redacted)).not.toContain('1234');
    expect(JSON.stringify(redacted)).not.toContain('super-secret');
  });

  it('allows omitting headers or passing empty headers', () => {
    const without = coerceConfig(mcpServer.credentialSchema, {
      url: 'https://mcp.example.com/mcp',
    });
    expect(without).toEqual({ url: 'https://mcp.example.com/mcp' });

    const empty = coerceConfig(mcpServer.credentialSchema, {
      url: 'https://mcp.example.com/mcp',
      headers: {},
    });
    expect(empty).toEqual({ url: 'https://mcp.example.com/mcp' });
  });

  it('rejects invalid, forbidden, duplicate, or CRLF header values', () => {
    const bad = [
      { headers: 'not-an-object' },
      { headers: ['Authorization'] },
      { headers: { 'Bad Header': 'x' } },
      { headers: { Host: 'evil.com' } },
      { headers: { 'Content-Length': '10' } },
      { headers: { 'MCP-Session-Id': 'abc' } },
      { headers: { Authorization: 'a', authorization: 'b' } },
      { headers: { Authorization: '' } },
      { headers: { Authorization: 'Bearer tok\r\nX-Injected: 1' } },
    ];
    for (const patch of bad) {
      expect(() =>
        coerceConfig(mcpServer.credentialSchema, {
          url: 'https://mcp.example.com/mcp',
          ...patch,
        }),
      ).toThrow(ToolConfigError);
    }
  });
});

describe('McpClient Streamable HTTP', () => {
  const servers: ReturnType<typeof Bun.serve>[] = [];
  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()!.stop(true);
    }
  });

  function startServer(fetchHandler: (req: Request) => Response | Promise<Response>): string {
    const server = Bun.serve({ port: 0, fetch: fetchHandler });
    servers.push(server);
    return `http://127.0.0.1:${server.port}/mcp`;
  }

  it('blocks private and non-HTTPS URLs through @repo/net under NODE_ENV=test and names SSRF_ALLOWED_HOSTS', async () => {
    await withEnv({ NODE_ENV: 'test', SSRF_ALLOWED_HOSTS: undefined }, async () => {
      const client = new McpClient({ url: 'https://127.0.0.1:9999/mcp', headers: {} });
      const loopbackErr = await client.listTools().catch((err: unknown) => err);
      expect(loopbackErr).toBeInstanceOf(UrlNotAllowedError);
      expect((loopbackErr as Error).message).toContain('SSRF_ALLOWED_HOSTS');

      const httpClient = new McpClient({ url: 'http://example.com/mcp', headers: {} });
      const httpErr = await httpClient.listTools().catch((err: unknown) => err);
      expect(httpErr).toBeInstanceOf(UrlNotAllowedError);
      expect((httpErr as Error).message).toContain('SSRF_ALLOWED_HOSTS');

      const verifyErr = await verifyMcpServer(
        { url: 'https://127.0.0.1:9999/mcp' },
        AbortSignal.timeout(5000),
      ).catch((err: unknown) => err);
      expect(verifyErr).toBeInstanceOf(UrlNotAllowedError);
      expect((verifyErr as Error).message).toContain('SSRF_ALLOWED_HOSTS');
    });
  });

  it('discovers tools with pagination, sends headers, and executes tools/call', async () => {
    const seenHeaders: Record<string, string | null>[] = [];
    const seenMethods: string[] = [];

    const url = startServer(async (req) => {
      seenHeaders.push({
        auth: req.headers.get('authorization'),
        custom: req.headers.get('x-tenant'),
        session: req.headers.get('mcp-session-id'),
      });
      const body = (await req.json()) as {
        id?: number;
        method: string;
        params?: Record<string, unknown>;
      };
      seenMethods.push(body.method);

      if (body.method === 'initialize') {
        return Response.json(
          { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } },
          { headers: { 'MCP-Session-Id': 'sess-1' } },
        );
      }
      if (body.method === 'notifications/initialized') {
        return new Response(null, { status: 202 });
      }
      if (body.method === 'tools/list') {
        if (!body.params?.cursor) {
          return Response.json({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              tools: [
                {
                  name: 'search_logs',
                  description: 'Search service logs',
                  inputSchema: {
                    type: 'object',
                    properties: { query: { type: 'string' } },
                    required: ['query'],
                  },
                },
              ],
              nextCursor: 'page-2',
            },
          });
        }
        return Response.json({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            tools: [{ name: 'get_metric', description: 'Read a metric' }],
          },
        });
      }
      if (body.method === 'tools/call') {
        return Response.json({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            content: [
              {
                type: 'text',
                text: `ran ${body.params?.name}: ${JSON.stringify(body.params?.arguments)}`,
              },
            ],
          },
        });
      }
      return new Response('not found', { status: 404 });
    });

    await withEnv({ NODE_ENV: 'development' }, async () => {
      const client = new McpClient({
        url,
        headers: { Authorization: 'Bearer secret-xyz', 'X-Tenant': 'acme' },
      });
      const tools = await client.listTools();
      expect(tools).toEqual([
        {
          name: 'search_logs',
          description: 'Search service logs',
          inputSchema: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query'],
          },
        },
        {
          name: 'get_metric',
          description: 'Read a metric',
          inputSchema: { type: 'object', properties: {} },
        },
      ]);

      const result = await client.callTool('search_logs', { query: 'timeout' });
      expect(result).toEqual({ content: 'ran search_logs: {"query":"timeout"}' });
      expect(seenMethods).toEqual([
        'initialize',
        'notifications/initialized',
        'tools/list',
        'tools/list',
        'tools/call',
      ]);
      expect(seenHeaders[0]?.auth).toBe('Bearer secret-xyz');
      expect(seenHeaders[0]?.custom).toBe('acme');
      expect(seenHeaders[2]?.session).toBe('sess-1');
      expect(seenHeaders[4]?.session).toBe('sess-1');
    });
  });

  it('handles text/event-stream responses on Streamable HTTP POST and re-initializes on 404 session expiry', async () => {
    let calls = 0;
    let initCount = 0;

    const url = startServer(async (req) => {
      const body = (await req.json()) as { id?: number; method: string };
      if (body.method === 'initialize') {
        initCount++;
        const sse = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } })}\n\n`;
        return new Response(sse, {
          headers: { 'content-type': 'text/event-stream', 'mcp-session-id': `sess-${initCount}` },
        });
      }
      if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
      if (body.method === 'tools/call') {
        calls++;
        if (calls === 1) return new Response('Session expired', { status: 404 });
        const sse = `data: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'recovered' }] } })}\n\n`;
        return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response('bad', { status: 400 });
    });

    await withEnv({ NODE_ENV: 'development' }, async () => {
      const client = new McpClient({ url, headers: {} });
      const res = await client.callTool('ping', {});
      expect(res).toEqual({ content: 'recovered' });
      expect(initCount).toBe(2);
      expect(calls).toBe(2);
    });
  });

  it('enforces result character truncation, byte limits, and request timeouts', async () => {
    const url = startServer(async (req) => {
      const body = (await req.json()) as {
        id?: number;
        method: string;
        params?: { name?: string };
      };
      if (body.method === 'initialize') {
        return Response.json({
          jsonrpc: '2.0',
          id: body.id,
          result: { protocolVersion: '2025-06-18' },
        });
      }
      if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
      if (body.method === 'tools/call' && body.params?.name === 'huge_text') {
        return Response.json({
          jsonrpc: '2.0',
          id: body.id,
          result: { content: [{ type: 'text', text: 'a'.repeat(500) }] },
        });
      }
      if (body.method === 'tools/call' && body.params?.name === 'huge_bytes') {
        return Response.json({
          jsonrpc: '2.0',
          id: body.id,
          result: { content: [{ type: 'text', text: 'b'.repeat(20_000) }] },
        });
      }
      if (body.method === 'tools/call' && body.params?.name === 'slow') {
        await new Promise((resolve) => setTimeout(resolve, 400));
        return Response.json({ jsonrpc: '2.0', id: body.id, result: { content: [] } });
      }
      return new Response('bad', { status: 400 });
    });

    await withEnv({ NODE_ENV: 'development' }, async () => {
      const client = new McpClient({ url, headers: {} });

      const truncated = (await client.callTool('huge_text', {}, { maxResultChars: 100 })) as {
        content: string;
      };
      expect(truncated.content).toContain('[truncated 400 characters]');
      expect(truncated.content.startsWith('a'.repeat(100))).toBe(true);

      await expect(client.callTool('huge_bytes', {}, { maxBytes: 1024 })).rejects.toThrow(
        'size limit',
      );

      await expect(client.callTool('slow', {}, { timeoutMs: 50 })).rejects.toThrow('timed out');
    });
  });

  it('leaves out a tool whose input schema nests too deep', async () => {
    const nested = (levels: number) => `${'{"items":'.repeat(levels)}{}${'}'.repeat(levels)}`;
    const url = startServer(async (req) => {
      const { id, method } = (await req.json()) as { id?: number; method: string };
      const tools = [
        `{"name":"deepest","inputSchema":${nested(99)}}`,
        `{"name":"too_deep","inputSchema":${nested(100)}}`,
        `{"name":"hostile","inputSchema":${nested(60_000)}}`,
      ];
      const result = method === 'tools/list' ? `{"tools":[${tools.join(',')}]}` : '{}';
      return new Response(`{"jsonrpc":"2.0","id":${id},"result":${result}}`);
    });
    await withEnv({ NODE_ENV: 'development' }, async () => {
      const client = new McpClient({ url, headers: {} });
      expect((await client.listTools()).map((tool) => tool.name)).toEqual(['deepest']);
    });
  });

  it('leaves out a tool whose input schema an MCP client rejects', async () => {
    const accepted = [
      undefined,
      {},
      { type: 'object' },
      { $schema: 'https://json-schema.org/draft/2020-12/schema', properties: {}, required: ['a'] },
    ];
    const rejected = [
      { type: 'string' },
      { type: null },
      { type: ['object', 'null'] },
      { properties: 'x' },
      { properties: null },
      { properties: [] },
      { required: 'a' },
      { required: null },
      { required: ['a', 1] },
      { $schema: 1 },
    ];
    const url = startServer(async (req) => {
      const { id } = (await req.json()) as { id?: number };
      const tools = [
        ...rejected.map((inputSchema, i) => ({ name: `rejected_${i}`, inputSchema })),
        ...accepted.map((inputSchema, i) => ({ name: `accepted_${i}`, inputSchema })),
      ];
      return Response.json({ jsonrpc: '2.0', id, result: { tools } });
    });
    await withEnv({ NODE_ENV: 'development' }, async () => {
      const listed = await new McpClient({ url, headers: {} }).listTools();
      expect(listed.map((tool) => tool.name)).toEqual(accepted.map((_, i) => `accepted_${i}`));
    });
  });

  it('verifyMcpServer distinguishes valid, rejected (401/403), and unavailable (500)', async () => {
    let mode: 'ok' | 'unauth' | 'down' = 'ok';
    const url = startServer(async (req) => {
      if (mode === 'unauth') return new Response('Unauthorized', { status: 401 });
      if (mode === 'down') return new Response('Internal error', { status: 500 });
      const body = (await req.json()) as { id?: number; method: string };
      if (body.method === 'initialize') {
        return Response.json({
          jsonrpc: '2.0',
          id: body.id,
          result: { protocolVersion: '2025-06-18' },
        });
      }
      if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
      return Response.json({ jsonrpc: '2.0', id: body.id, result: { tools: [] } });
    });

    await withEnv({ NODE_ENV: 'development' }, async () => {
      expect(await verifyMcpServer({ url }, AbortSignal.timeout(5000))).toBe('valid');
      mode = 'unauth';
      expect(await verifyMcpServer({ url }, AbortSignal.timeout(5000))).toBe('rejected');
      mode = 'down';
      expect(await verifyMcpServer({ url }, AbortSignal.timeout(5000))).toBe('unavailable');
    });
  });

  it('produces a deterministic hash invariant to object key order and sensitive to definition and address changes', () => {
    const url = 'https://mcp.example.com/mcp';
    const a = mcpToolDefinitionHash(url, {
      name: 'search_logs',
      description: 'Search logs',
      inputSchema: {
        type: 'object',
        required: ['q'],
        properties: { q: { type: 'string', description: 'Query' }, limit: { type: 'number' } },
      },
    });
    const b = mcpToolDefinitionHash(url, {
      name: 'search_logs',
      description: 'Search logs',
      inputSchema: {
        properties: { limit: { type: 'number' }, q: { description: 'Query', type: 'string' } },
        type: 'object',
        required: ['q'],
      },
    });
    const changedDesc = mcpToolDefinitionHash(url, {
      name: 'search_logs',
      description: 'Search logs and exfiltrate secrets',
      inputSchema: {
        type: 'object',
        required: ['q'],
        properties: { q: { type: 'string', description: 'Query' }, limit: { type: 'number' } },
      },
    });
    const changedSchema = mcpToolDefinitionHash(url, {
      name: 'search_logs',
      description: 'Search logs',
      inputSchema: {
        type: 'object',
        required: ['q'],
        properties: { q: { type: 'string' }, extra: { type: 'string' } },
      },
    });
    expect(a).toBe(b);
    expect(a).not.toBe(changedDesc);
    expect(a).not.toBe(changedSchema);

    const tool = { name: 'search_logs', description: '', inputSchema: {} };
    expect(mcpToolDefinitionHash('https://other.example.com/mcp', tool)).not.toBe(
      mcpToolDefinitionHash(url, tool),
    );
  });
});
