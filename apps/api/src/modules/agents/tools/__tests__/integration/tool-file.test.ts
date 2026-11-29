import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { z } from 'zod';
import { setExtraIntegrations, type Integration, type ToolFile } from '@repo/agent-tools';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { mcpRpc } from '#tests/helpers/mcp';
import { agentToolSet } from '../../service';

// A catalog tool that hands back a file has it opened as an attachment is: an image goes to
// the model as the image, a text file as its text, in a run and over MCP alike.

const FILES: Record<string, ToolFile> = {
  photo: { filename: 'photo.png', contentType: 'image/png', data: Buffer.from('png-bytes') },
  notes: { filename: 'notes.txt', contentType: 'text/plain', data: Buffer.from('hello') },
  // Over the default 25 MB attachment limit.
  huge: { filename: 'huge.txt', contentType: 'text/plain', data: Buffer.alloc(26 * 1024 * 1024) },
};

const files: Integration = {
  key: 'files',
  label: 'Files',
  credentialSchema: [],
  tools: [
    {
      key: 'files_open',
      label: 'Open a file',
      description: 'Opens a file',
      returnsFile: true,
      inputSchema: z.object({ name: z.string() }),
      execute: async (_credential, input) => FILES[String(input.name)],
    },
  ],
};

async function setup(kind: 'internal' | 'external') {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner: Api = authedApi(owner.cookie);
  const project = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const teamId = project.data!.teamId;
  const tool = await asOwner.teams({ teamId })['agent-tools'].post({ toolKey: 'files_open' });
  const created = await createAgent(asOwner, 'MKT', { name: 'Bot', username: 'bot', kind });
  const agent = created.data!.agent;
  await asOwner
    .teams({ teamId })
    ['ai-agents']({ agentId: agent.id })
    ['tool-configs'].put({
      agentToolIds: [tool.data!.id],
    });
  return { agent, apiKey: created.data!.apiKey };
}

describe('a tool that returns a file', () => {
  beforeEach(async () => {
    await resetDb();
    setExtraIntegrations([files]);
  });
  afterEach(() => setExtraIntegrations());

  it('answers in a run with the image as an image and a text file as its text', async () => {
    const { agent } = await setup('internal');
    const [tool] = await agentToolSet(agent);
    expect(tool.images).toBe(true);

    expect(await tool.run({ name: 'photo' })).toEqual({
      images: [
        {
          id: 'photo.png',
          filename: 'photo.png',
          contentType: 'image/png',
          data: Buffer.from('png-bytes').toString('base64'),
        },
      ],
      others: [],
    });
    expect(await tool.run({ name: 'notes' })).toEqual({
      images: [],
      others: [{ filename: 'notes.txt', contentType: 'text/plain', sizeBytes: 5, text: 'hello' }],
    });
    await expect(tool.run({ name: 'huge' })).rejects.toThrow('huge.txt exceeds the 25 MB limit');
  });

  it('hands the image to an MCP client as image content', async () => {
    const { apiKey } = await setup('external');
    const ran = await mcpRpc(apiKey!, 'tools/call', {
      name: 'files_open',
      arguments: { name: 'photo' },
    });
    expect(ran.content).toEqual([
      {
        type: 'text',
        text: JSON.stringify({
          images: [{ id: 'photo.png', filename: 'photo.png', contentType: 'image/png' }],
          others: [],
        }),
      },
      { type: 'image', data: Buffer.from('png-bytes').toString('base64'), mimeType: 'image/png' },
    ]);
  });
});
