import { beforeEach, describe, expect, it } from 'bun:test';
import { db, agentRun } from '@repo/db';
import { eq } from 'drizzle-orm';
import { apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createRole } from '#tests/helpers/roles';
import { addProjectMember } from '#tests/helpers/members';

async function setup() {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'RUN', name: 'Runs' });
  const view = (await api.projects({ projectKey: 'RUN' }).get()).data!;
  const created = (
    await createAgent(api, 'RUN', {
      name: 'Runner',
      username: 'runner',
      kind: 'external',
      triggerOnMention: true,
    })
  ).data!;
  const issue = (
    await api.projects({ projectKey: 'RUN' }).issues.post({
      title: 'Run this',
      columnId: view.columns[0].id,
    })
  ).data!;
  await api.issues({ issueId: issue.id }).comments.post({ body: '@runner start' });
  return { api, issue, agent: created.agent, runner: apiKeyApi(created.apiKey!) };
}

describe('working runs', () => {
  beforeEach(resetDb);

  it('lists an issue while its run works, with the agent user', async () => {
    const { api, issue, agent, runner } = await setup();
    expect((await api['agent-runs'].working.get()).data).toEqual([]);

    const run = (await runner['agent-runs'].claim.post()).data!.run!;
    const working = await api['agent-runs'].working.get();
    expect(working.status).toBe(200);
    expect(working.data).toEqual([{ issueId: issue.id, agentUserId: agent.userId }]);

    await runner['agent-runs']({ runId: run.id }).result.post({
      status: 'success',
      output: 'Done',
    });
    expect((await api['agent-runs'].working.get()).data).toEqual([]);
  });

  it('leaves out a run whose lease ran out', async () => {
    const { api, runner } = await setup();
    const run = (await runner['agent-runs'].claim.post()).data!.run!;
    await db
      .update(agentRun)
      .set({ nextAttemptAt: new Date(0) })
      .where(eq(agentRun.id, run.id));
    expect((await api['agent-runs'].working.get()).data).toEqual([]);
  });

  it('shows the runs only to whoever reads the project agents', async () => {
    const { api, issue, runner } = await setup();
    await runner['agent-runs'].claim.post();
    const reader = await addProjectMember(
      api,
      'RUN',
      (
        await createRole(api, 'RUN', {
          name: 'Run reader',
          permissions: { ai_agents: { read: true } },
        })
      ).data!.id,
    );
    const denied = await addProjectMember(
      api,
      'RUN',
      (
        await createRole(api, 'RUN', {
          name: 'Work items only',
          permissions: { work_items: { read: true } },
        })
      ).data!.id,
    );
    expect((await reader['agent-runs'].working.get()).data).toMatchObject([{ issueId: issue.id }]);
    expect((await denied['agent-runs'].working.get()).data).toEqual([]);
  });
});
