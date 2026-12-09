import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createCredential } from '#tests/helpers/integrations';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { getMastra } from '#modules/agents/core/runtime/observability';
import { setRunRefusal } from '#modules/agents/core/run-refusal';

// An OpenAI-compatible model that answers every call with a fixed summary and keeps what
// it was sent, so a test reads the prompt and the tool list of the call.
const SUMMARY = '**Decision so far** — Ship on Friday.';
let requests: { messages: { role: string; content: unknown }[]; tools?: unknown[] }[] = [];

describe('thread summary', () => {
  let endpoint: ReturnType<typeof Bun.serve>;

  beforeEach(async () => {
    await resetDb();
    process.env.EDITION = 'pro';
    requests = [];
    endpoint = Bun.serve({
      port: 0,
      fetch: async (req) => {
        requests.push((await req.json()) as (typeof requests)[number]);
        return Response.json({
          id: 'x',
          object: 'chat.completion',
          created: 0,
          model: 'm',
          choices: [
            { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: SUMMARY } },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        });
      },
    });
  });

  afterEach(async () => {
    setRunRefusal();
    delete process.env.EDITION;
    await endpoint.stop(true);
    await getMastra().observability.flush();
  });

  async function setup({ withAgent = true } = {}) {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    if (withAgent) {
      const credentialId = await createCredential(asOwner, 'MKT', {
        integrationKey: 'openai-compatible',
        credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${endpoint.port}/v1` },
      });
      await createAgent(asOwner, 'MKT', {
        name: 'Scribe',
        username: 'scribe',
        kind: 'internal',
        modelCredentialId: credentialId,
        model: 'any-model',
      });
    }
    const issue = (
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: view.data!.columns[0].id, title: 'Release date' })
    ).data!;
    return { owner, asOwner, issue };
  }

  it("sums up the thread with the agent's model and sends it no tools", async () => {
    const { asOwner, issue } = await setup();
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'Can we ship Friday?' });
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'Yes, Friday works.' });

    const { data, status } = await asOwner.issues({ issueId: issue.id })['thread-summary'].post();

    expect(status).toBe(200);
    expect(data).toEqual({ summary: SUMMARY, agentName: 'Scribe' });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.tools).toBeUndefined();
    const prompt = JSON.stringify(requests[0]!.messages.at(-1)!.content);
    expect(prompt).toContain(`${issue.identifier}: Release date`);
    expect(prompt).toContain('Owner: Can we ship Friday?');
    expect(prompt.indexOf('Can we ship')).toBeLessThan(prompt.indexOf('Friday works'));
  });

  it('is refused as a run is, such as over an AI budget', async () => {
    const { asOwner, issue } = await setup();
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'Hello' });
    setRunRefusal(async () => 'The monthly AI budget is spent');

    const res = await asOwner.issues({ issueId: issue.id })['thread-summary'].post();

    expect(res.status).toBe(403);
    expect(requests).toHaveLength(0);
  });

  it('refuses an issue with no comments', async () => {
    const { asOwner, issue } = await setup();

    const res = await asOwner.issues({ issueId: issue.id })['thread-summary'].post();

    expect(res.status).toBe(400);
    expect(requests).toHaveLength(0);
  });

  it('says so when no internal agent with an AI provider works in the project', async () => {
    const { asOwner, issue } = await setup({ withAgent: false });
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'Hello' });

    const res = await asOwner.issues({ issueId: issue.id })['thread-summary'].post();

    expect(res.status).toBe(409);
    expect((res.error?.value as { code?: string }).code).toBe('no_summary_agent');
  });

  it('refuses a member who may not use the AI agents', async () => {
    const { asOwner, issue } = await setup();
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'Hello' });
    const role = await createRole(asOwner, 'MKT', {
      name: 'Reader',
      permissions: { work_items: { read: true } },
    });
    const reader = await addProjectMember(asOwner, 'MKT', role.data!.id);

    const res = await reader.issues({ issueId: issue.id })['thread-summary'].post();

    expect(res.status).toBe(403);
    expect(requests).toHaveLength(0);
  });

  it('refuses somebody outside the project', async () => {
    const { issue } = await setup();
    const stranger = authedApi((await signUpTestUser()).cookie);

    const res = await stranger.issues({ issueId: issue.id })['thread-summary'].post();

    expect(res.status).toBe(403);
    expect(requests).toHaveLength(0);
  });

  it('is not there without the edition', async () => {
    const { asOwner, issue } = await setup();
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'Hello' });
    delete process.env.EDITION;

    const res = await asOwner.issues({ issueId: issue.id })['thread-summary'].post();

    expect(res.status).toBe(404);
  });
});
