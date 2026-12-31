import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { sql } from 'drizzle-orm';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { setEmailBaselineReader } from '#modules/agents/schedules/email-baseline';
import { processAgentRuns } from '../../run-poller';
import { getMastra } from '../../runtime/observability';

describe('an email run at work when its mailbox credential is deleted', () => {
  let model: ReturnType<typeof Bun.serve>;
  let asked = Promise.withResolvers<void>();
  let answer = Promise.withResolvers<void>();

  beforeEach(async () => {
    await resetDb();
    setEmailBaselineReader(async () => null);
    asked = Promise.withResolvers();
    answer = Promise.withResolvers();
    model = Bun.serve({
      port: 0,
      async fetch() {
        asked.resolve();
        await answer.promise;
        return Response.json({
          id: 'x',
          object: 'chat.completion',
          created: 0,
          model: 'any-model',
          choices: [
            { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'Done.' } },
          ],
        });
      },
    });
  });

  afterEach(async () => {
    setEmailBaselineReader();
    await model.stop(true);
    await getMastra().observability.flush();
  });

  it('leaves no thread and no mail text', async () => {
    const asOwner = authedApi((await signUpTestUser({ name: 'Owner' })).cookie);
    const { id: projectId, teamId } = (
      await createProject(asOwner, { key: 'MKT', name: 'Marketing' })
    ).data!;
    const modelCredentialId = await createCredential(asOwner, 'MKT', {
      integrationKey: 'openai-compatible',
      credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${model.port}/v1` },
    });
    const { agent } = (
      await createAgent(asOwner, 'MKT', {
        name: 'Mail Bot',
        username: 'mailbot',
        kind: 'internal',
        modelCredentialId,
        model: 'any-model',
        memoryEnabled: true,
      })
    ).data!;
    const credentialId = await createCredential(asOwner, 'MKT', {
      integrationKey: 'email',
      credential: {
        address: 'support@example.com',
        password: 'app-password',
        imapHost: 'imap.example.com',
      },
    });
    const schedule = (
      await asOwner.projects({ projectKey: 'MKT' })['agent-schedules'].post({
        agentId: agent.id,
        name: 'Triage mail',
        type: 'email',
        credentialId,
      })
    ).data!;
    // The worker queues this run.
    const threadId = `email:${schedule.id}:${agent.id}:${crypto.randomUUID()}`;
    await db.insert(agentRun).values({
      agentId: agent.id,
      projectId,
      scheduleId: schedule.id,
      trigger: 'email',
      openOnly: true,
      threadId,
      prompt: 'The text of the mail',
    });

    const processing = processAgentRuns();
    await asked.promise;
    const deleted = await asOwner.teams({ teamId }).integrations({ credentialId }).delete();
    expect(deleted.status).toBe(204);
    answer.resolve();
    await processing;

    const [left] = await db.execute(sql`
      SELECT (SELECT count(*)::int FROM mastra_threads WHERE id = ${threadId}) AS threads,
             (SELECT count(*)::int FROM mastra_messages WHERE thread_id = ${threadId}) AS messages
    `);
    expect(left).toEqual({ threads: 0, messages: 0 });
  }, 20_000);
});
