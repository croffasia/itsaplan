import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  Client,
  StreamableHTTPClientTransport,
  type VersionNegotiationOptions,
} from '@modelcontextprotocol/client';
import { auth } from '@repo/auth';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { routeTools } from '../../generate';
import { CATALOG_INSTRUCTIONS } from '../../instructions';
import { callTool } from '../helpers';

const CLIENTS: { name: string; mode: VersionNegotiationOptions['mode']; era: string }[] = [
  { name: 'a client that opens with initialize', mode: 'legacy', era: 'legacy' },
  { name: 'a client that asks for the newest revision', mode: 'auto', era: 'modern' },
  { name: 'a client of revision 2026-07-28 only', mode: { pin: '2026-07-28' }, era: 'modern' },
];

const clients: Client[] = [];
let responses: Response[] = [];

async function connect(mode: VersionNegotiationOptions['mode'], search = '') {
  const owner = await signUpTestUser();
  await createProject(authedApi(owner.cookie), { key: 'MKT', name: 'Marketing' });
  const { key } = await auth.api.createApiKey({ body: { userId: owner.userId, name: 'mcp' } });
  const client = new Client(
    { name: 'protocol-versions-test', version: '1.0.0' },
    { versionNegotiation: { mode } },
  );
  const transport = new StreamableHTTPClientTransport(new URL(`http://localhost/mcp${search}`), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
    fetch: async (url, init) => {
      const response = await app.handle(new Request(url, init));
      responses.push(response);
      return response;
    },
  });
  await client.connect(transport);
  clients.push(client);
  return client;
}

describe('MCP protocol revisions at one address', () => {
  beforeEach(async () => {
    responses = [];
    await resetDb();
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  for (const { name, mode, era } of CLIENTS) {
    it(`serves ${name}`, async () => {
      const client = await connect(mode);
      expect(client.getProtocolEra()).toBe(era as 'legacy' | 'modern');
      expect(client.getInstructions()).toBe(CATALOG_INSTRUCTIONS);

      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toContain('list_projects');

      const projects = await callTool(client, { name: 'list_projects' });
      expect(projects.isError).toBe(false);
      expect(projects.structuredContent).toMatchObject({ ok: true, data: [{ key: 'MKT' }] });
      // Only a stream carries the heartbeat that keeps a long call open.
      expect(responses.at(-1)!.headers.get('content-type')).toContain('text/event-stream');

      const unknown = await callTool(client, { name: 'no_such_tool' });
      expect(unknown.isError).toBe(true);
      expect(unknown.structuredContent).toMatchObject({ ok: false, status: 404 });
    });
  }

  for (const mode of ['legacy', 'auto'] as const) {
    it(`lists every tool with its output schema, mode ${mode}`, async () => {
      const client = await connect(mode, '?tools=all');

      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(
        routeTools(app)
          .map((tool) => tool.name)
          .sort(),
      );
      // The client checks the result against the tool's output schema.
      const projects = await callTool(client, { name: 'list_projects' });
      expect(projects.structuredContent).toMatchObject({ ok: true, data: [{ key: 'MKT' }] });
    });
  }

  it('opens no subscription stream', async () => {
    const client = await connect({ pin: '2026-07-28' });

    await expect(client.listen({ toolsListChanged: true })).rejects.toThrow('Subscription limit');
  });
});
