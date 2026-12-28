import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { processAgentRuns } from '../../run-poller';
import { getMastra } from '../../runtime/observability';

// An issue or a page keeps its id when it moves to another project. The agent's memory of it
// must stay in the project it was read in, or a run in the new project hands the model what
// the agent read in the former one.

const SECRET = 'Only the source project reads this';

// An OpenAI-compatible model that first asks for one issue, then answers. Each request body
// is kept, so a test can see what the model was given.
function stubModel() {
  const requests: string[] = [];
  let readIssueId: number | null = null;
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const body = await req.text();
      requests.push(body);
      const asksTool = readIssueId !== null;
      const toolCall = {
        id: 'call_1',
        type: 'function',
        function: { name: 'get_issue', arguments: JSON.stringify({ issueId: readIssueId }) },
      };
      readIssueId = null;
      const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
      if (!(JSON.parse(body) as { stream?: boolean }).stream) {
        const message = {
          role: 'assistant',
          content: asksTool ? '' : 'Done.',
          ...(asksTool ? { tool_calls: [toolCall] } : {}),
        };
        return Response.json({
          id: 'x',
          object: 'chat.completion',
          created: 0,
          model: 'm',
          choices: [{ index: 0, finish_reason: asksTool ? 'tool_calls' : 'stop', message }],
          usage,
        });
      }
      const chunk = (choice: object, extra: object = {}) =>
        `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [{ index: 0, ...choice }], ...extra })}\n\n`;
      let out = chunk({ delta: { role: 'assistant', content: asksTool ? '' : 'Done.' } });
      if (asksTool) out += chunk({ delta: { tool_calls: [{ index: 0, ...toolCall }] } });
      out += chunk({ delta: {}, finish_reason: asksTool ? 'tool_calls' : 'stop' }, { usage });
      return new Response(`${out}data: [DONE]\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  return {
    port: server.port,
    requests,
    readNext: (issueId: number) => {
      readIssueId = issueId;
    },
    stop: () => server.stop(true),
  };
}

describe("a moved issue or page's agent memory", () => {
  let model: ReturnType<typeof stubModel>;

  beforeEach(async () => {
    await resetDb();
    model = stubModel();
  });

  afterEach(async () => {
    await model.stop();
    await getMastra().observability.flush();
  });

  async function setup() {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const src = (await createProject(asOwner, { key: 'SRC', name: 'Source' })).data!;
    const dst = (await createProject(asOwner, { key: 'DST', name: 'Destination' })).data!;
    const credentialId = await createCredential(asOwner, 'SRC', {
      integrationKey: 'openai-compatible',
      credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${model.port}/v1` },
    });
    const agent = (
      await createAgent(asOwner, 'SRC', {
        name: 'Bot',
        username: 'bot',
        kind: 'internal',
        modelCredentialId: credentialId,
        model: 'any-model',
        memoryEnabled: true,
      })
    ).data!.agent;
    await asOwner
      .teams({ teamId: src.teamId })
      ['ai-agents']({ agentId: agent.id })
      .projects.put({ projectIds: [src.id, dst.id] });
    const columnId = (await asOwner.projects({ projectKey: 'SRC' }).get()).data!.columns[0]!.id;
    const secret = (
      await asOwner.projects({ projectKey: 'SRC' }).issues.post({ columnId, title: SECRET })
    ).data!;
    const task = (
      await asOwner.projects({ projectKey: 'SRC' }).issues.post({ columnId, title: 'Task' })
    ).data!;
    return { asOwner, dst, secret, task };
  }

  // A page in the source project with a thread of comments to mention the agent in.
  async function page(asOwner: Awaited<ReturnType<typeof setup>>['asOwner']) {
    const created = (
      await asOwner.projects({ projectKey: 'SRC' }).documents.post({
        title: 'Plan',
        content: 'Hello world',
        contentJson: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
        },
      })
    ).data!;
    const doc = asOwner.documents({ documentId: created.id });
    const root = (
      await doc.comments.post({
        body: 'Is this right?',
        quote: 'Hello',
        from: 1,
        to: 6,
        version: created.version,
      })
    ).data!;
    return { doc, rootId: root.id };
  }

  // The first case starts the agent runtime, runs a tool, moves the issue and runs the agent again.
  it('does not hand a run in the new project what the agent read in the former one', async () => {
    const { asOwner, dst, secret, task } = await setup();
    model.readNext(secret.id);
    await asOwner.issues({ issueId: task.id }).comments.post({ body: '@bot look around' });
    await processAgentRuns();
    expect(model.requests.some((body) => body.includes(SECRET))).toBe(true);

    const moved = await asOwner.issues({ issueId: task.id }).move.post({ projectId: dst.id });
    expect(moved.status).toBe(200);
    model.requests.length = 0;
    await asOwner.issues({ issueId: task.id }).comments.post({ body: '@bot carry on' });
    await processAgentRuns();

    expect(model.requests).toHaveLength(1);
    expect(model.requests.some((body) => body.includes(SECRET))).toBe(false);
  }, 20_000);

  it('still recalls the earlier runs while the issue stays in its project', async () => {
    const { asOwner, secret, task } = await setup();
    model.readNext(secret.id);
    await asOwner.issues({ issueId: task.id }).comments.post({ body: '@bot look around' });
    await processAgentRuns();
    model.requests.length = 0;

    await asOwner.issues({ issueId: task.id }).comments.post({ body: '@bot carry on' });
    await processAgentRuns();

    expect(model.requests.some((body) => body.includes(SECRET))).toBe(true);
  });

  it('does not hand a run on a moved page what the agent read in the former project', async () => {
    const { asOwner, dst, secret } = await setup();
    const { doc, rootId } = await page(asOwner);
    model.readNext(secret.id);
    await doc.comments.post({ parentId: rootId, body: '@bot look around' });
    await processAgentRuns();
    expect(model.requests.some((body) => body.includes(SECRET))).toBe(true);

    const moved = await doc.move.post({
      projectId: dst.id,
      parentId: null,
      version: (await doc.get()).data!.version,
    });
    expect(moved.status).toBe(200);
    model.requests.length = 0;
    await doc.comments.post({ parentId: rootId, body: '@bot carry on' });
    await processAgentRuns();

    expect(model.requests.length).toBeGreaterThan(0);
    expect(model.requests.some((body) => body.includes(SECRET))).toBe(false);
  });
});
