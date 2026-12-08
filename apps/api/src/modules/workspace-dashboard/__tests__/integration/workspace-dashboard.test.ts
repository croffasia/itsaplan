import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { authedApi, createProject } from '#tests/helpers/app';
import { createAgent, projectIdOf, teamOf } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// Treaty revives the day strings into Dates, though their type says string.
const dayOf = (v: unknown) => new Date(v as string).toISOString().slice(0, 10);

beforeEach(async () => {
  await resetDb();
  process.env.EDITION = 'pro';
});
afterEach(() => {
  delete process.env.EDITION;
});

// The instance owner's workspace with one project, MKT.
async function setup() {
  const owner = await signUpTestUser({ name: 'Root' });
  const ownerApi = authedApi(owner.cookie);
  await createProject(ownerApi, { key: 'MKT', name: 'Marketing' });
  const project = ownerApi.projects({ projectKey: 'MKT' });
  const columns = (await project.get()).data!.columns;
  return { owner, ownerApi, project, columns, workspaceId: owner.workspaceId! };
}

describe('GET /workspaces/:workspaceId/dashboard', () => {
  it('counts what the workspace holds and what happened in it', async () => {
    const { owner, ownerApi, project, columns, workspaceId } = await setup();
    const todo = columns.find((c) => c.stateType === 'unstarted')!;
    const done = columns.find((c) => c.stateType === 'completed')!;
    await project.settings.estimates.patch({ points: false, time: false, logging: true });
    const open = (await project.issues.post({ columnId: todo.id, title: 'Open' })).data!;
    const closed = (await project.issues.post({ columnId: todo.id, title: 'Closed' })).data!;
    await ownerApi.issues({ issueId: closed.id }).patch({ columnId: done.id });
    const today = new Date().toISOString().slice(0, 10);
    await ownerApi.issues({ issueId: open.id }).worklogs.post({ minutes: 90, spentOn: today });
    const created = await createAgent(ownerApi, 'MKT', {
      name: 'Bot',
      username: 'bot',
      kind: 'external',
    });
    const agent = created.data!.agent;
    const projectId = await projectIdOf(ownerApi, 'MKT');
    await db.insert(agentRun).values([
      { agentId: agent.id, projectId, prompt: 'A', threadId: 'run:a', status: 'success' },
      { agentId: agent.id, projectId, prompt: 'B', threadId: 'run:b', status: 'failed' },
    ]);

    const { data, status } = await ownerApi.workspaces({ workspaceId }).dashboard.get();

    expect(status).toBe(200);
    expect(data!.summary).toMatchObject({
      teams: 1,
      projects: 1,
      people: 1,
      agents: 1,
      openIssues: 1,
    });
    expect(data!.agents).toMatchObject({ runs: 2, failed: 1, top: [{ name: 'Bot', runs: 2 }] });
    expect(data!.agents.days).toHaveLength(30);
    const lastRunDay = data!.agents.days.at(-1)!;
    expect([dayOf(lastRunDay.day), lastRunDay.count]).toEqual([today, 2]);
    expect(data!.time).toMatchObject({
      minutes: 90,
      people: 1,
      top: [{ userId: owner.userId, minutes: 90 }],
    });
    const lastTimeDay = data!.time.days.at(-1)!;
    expect([dayOf(lastTimeDay.day), lastTimeDay.count]).toEqual([today, 90]);
    expect(data!.flow).toEqual({ created: 2, closed: 1 });
    expect(data!.projects).toMatchObject([{ key: 'MKT', name: 'Marketing' }]);
    expect(data!.projects[0]!.changes).toBeGreaterThan(0);
    expect(data!.teams).toHaveLength(1);
  });

  it('leaves out an archived project', async () => {
    const { ownerApi, project, columns, workspaceId } = await setup();
    await project.issues.post({ columnId: columns[0]!.id, title: 'Gone' });
    const teamId = await teamOf(ownerApi, 'MKT');
    const projectId = await projectIdOf(ownerApi, 'MKT');
    await ownerApi.teams({ teamId }).projects({ projectId }).archive.post();

    const { data } = await ownerApi.workspaces({ workspaceId }).dashboard.get();

    expect(data!.summary).toMatchObject({ projects: 0, openIssues: 0 });
    expect(data!.flow.created).toBe(0);
    expect(data!.projects).toEqual([]);
  });

  it('answers 404 to somebody who does not manage the workspace', async () => {
    const { workspaceId } = await setup();
    const person = authedApi((await signUpTestUser()).cookie);

    expect((await person.workspaces({ workspaceId }).dashboard.get()).status).toBe(404);
  });

  it('is not there without the edition', async () => {
    const { ownerApi, workspaceId } = await setup();
    delete process.env.EDITION;

    expect((await ownerApi.workspaces({ workspaceId }).dashboard.get()).status).toBe(404);
  });
});
