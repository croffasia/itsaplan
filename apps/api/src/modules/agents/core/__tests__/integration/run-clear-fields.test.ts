import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { runAgent } from '../../runtime';
import { getMastra } from '../../runtime/observability';

// An OpenAI-compatible model that makes one update_issue call with `update`, then answers.
let update: Record<string, unknown> | null = null;

function reply(): Response {
  const message = update
    ? {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'update_issue', arguments: JSON.stringify(update) },
          },
        ],
      }
    : { role: 'assistant', content: 'Done.' };
  const finish = update ? 'tool_calls' : 'stop';
  update = null;
  return Response.json({
    id: 'x',
    object: 'chat.completion',
    created: 0,
    model: 'm',
    choices: [{ index: 0, finish_reason: finish, message }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });
}

describe('agent run that clears issue fields', () => {
  let endpoint: ReturnType<typeof Bun.serve>;

  beforeEach(async () => {
    await resetDb();
    endpoint = Bun.serve({ port: 0, fetch: reply });
  });

  afterEach(async () => {
    await endpoint.stop(true);
    await getMastra().observability.flush();
  });

  it('clears the fields the model sends as null and keeps the ones it leaves out', async () => {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const issue = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({
        columnId: view.data!.columns[0].id,
        title: 'Task',
        dueDate: '2027-01-15',
        assigneeUserId: owner.userId,
        priority: 'high',
      })
    ).data!;
    const credentialId = await createCredential(asOwner, 'MKT', {
      integrationKey: 'openai-compatible',
      credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${endpoint.port}/v1` },
    });
    const agent = (
      await createAgent(asOwner, 'MKT', {
        name: 'Bot',
        username: 'bot',
        kind: 'internal',
        modelCredentialId: credentialId,
        model: 'any-model',
        tools: ['update_issue'],
      })
    ).data!.agent;

    update = { issueId: issue.id, dueDate: null, assigneeUserId: null };
    await runAgent(agent.id, [agent.projects[0].id], 'Clear the due date and the assignee', {
      callerUserId: owner.userId,
    });

    const after = await asOwner.issues({ issueId: issue.id }).get();
    expect(after.data).toMatchObject({ dueDate: null, assigneeUserId: null, priority: 'high' });
  });
});
