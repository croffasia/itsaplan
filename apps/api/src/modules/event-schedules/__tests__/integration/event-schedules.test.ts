import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { installEventSchedules, removeEventSchedules } from '../../install';

const schedules = (api: Api) => api.projects({ projectKey: 'MKT' })['agent-schedules'];

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const columnId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns[0]!.id;
  const agentId = (
    await createAgent(asOwner, 'MKT', { name: 'Triage', username: 'triage', kind: 'internal' })
  ).data!.agent.id;
  const schedule = async (type: string) =>
    (await schedules(asOwner).post({ agentId, name: type, type, prompt: 'Look at it.' })).data!.id;
  const createIssue = async (title = 'Checkout fails') =>
    (await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title })).data!.id;
  return { owner, asOwner, schedule, createIssue };
}

async function runsOf(api: Api, scheduleId: number) {
  return (await schedules(api)({ scheduleId }).runs.get()).data!;
}

describe('event schedules', () => {
  beforeEach(async () => {
    await resetDb();
    installEventSchedules();
  });
  afterEach(removeEventSchedules);

  it('runs on a new issue, with the issue in the prompt', async () => {
    const { asOwner, schedule, createIssue } = await setup();
    const scheduleId = await schedule('issue.created');
    await createIssue('Checkout fails');
    const [run] = await runsOf(asOwner, scheduleId);
    expect(run.trigger).toBe('event');
    expect(run.prompt).toContain('MKT-1');
    expect(run.prompt).toContain('"Checkout fails" was created.');
    expect(run.prompt).toContain('Look at it.');
  });

  it('runs when an issue is assigned, not when it is unassigned', async () => {
    const { owner, asOwner, schedule, createIssue } = await setup();
    const scheduleId = await schedule('issue.assigned');
    const issueId = await createIssue();
    await asOwner.issues({ issueId }).patch({ assigneeUserId: owner.userId });
    await asOwner.issues({ issueId }).patch({ assigneeUserId: null });
    expect(await runsOf(asOwner, scheduleId)).toHaveLength(1);
  });

  it('runs when a label is added, not when one is removed', async () => {
    const { asOwner, schedule, createIssue } = await setup();
    const scheduleId = await schedule('issue.label_added');
    const label = (
      await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug', color: '#ff0000' })
    ).data!;
    const issueId = await createIssue();
    await asOwner.issues({ issueId }).patch({ labelIds: [label.id] });
    await asOwner.issues({ issueId }).patch({ labelIds: [] });
    expect(await runsOf(asOwner, scheduleId)).toHaveLength(1);
  });

  it('runs on a comment, on its issue', async () => {
    const { asOwner, schedule, createIssue } = await setup();
    const scheduleId = await schedule('comment.created');
    const issueId = await createIssue();
    await asOwner.issues({ issueId }).comments.post({ body: 'Seen on Safari too' });
    const [run] = await runsOf(asOwner, scheduleId);
    expect(run.prompt).toContain('A comment was added to work item MKT-1');
  });

  it('does not run while paused, and refuses the types without the edition', async () => {
    const { asOwner, schedule, createIssue } = await setup();
    const scheduleId = await schedule('issue.created');
    await schedules(asOwner)({ scheduleId }).patch({ status: 'paused' });
    await createIssue();
    expect(await runsOf(asOwner, scheduleId)).toHaveLength(0);

    removeEventSchedules();
    const refused = await schedules(asOwner).post({
      agentId: 1,
      name: 'x',
      type: 'issue.created',
    });
    expect(refused.status).toBe(400);
  });
});
