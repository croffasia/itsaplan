import { beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { asc } from 'drizzle-orm';
import { setWorkspaceLocks } from '#shared/workspace-locks';
import { createAgent } from '#tests/helpers/agents';
import { apiKeyApi, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { actFor } from '../../../core/run-initiator';
import { enqueueAgentRun, markRunSuccess } from '../../../core/run-queue';

// What a run keeps when it resumes after an approval, including when its issue or page moved.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const from = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const to = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
  await asOwner.teams({ teamId: from.teamId })['approval-actions'].put({
    actions: ['update_issue', 'update_document'],
    ask: true,
  });
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Bot',
    username: 'bot',
    kind: 'external',
    projectIds: [from.id, to.id],
  });
  const { agent, apiKey } = created.data!;
  return {
    workspaceId: owner.workspaceId!,
    asOwner,
    asAgent: apiKeyApi(apiKey!),
    agentId: agent.id,
    from,
    to,
  };
}

async function addIssue(api: Api, title: string, parentId?: number): Promise<number> {
  const project = api.projects({ projectKey: 'MKT' });
  const columnId = (await project.get()).data!.columns[0].id;
  return (await project.issues.post({ columnId, title, parentId })).data!.id;
}

const addPage = async (api: Api, title: string, parentId: number | null = null) =>
  (await api.projects({ projectKey: 'MKT' }).documents.post({ title, parentId })).data!;

const askToRename = (api: Api, issueId: number) => api.issues({ issueId }).patch({ title: 'New' });

const askToRewrite = (api: Api, page: { id: number; version: number }) =>
  api.documents({ documentId: page.id }).patch({ version: page.version, title: 'New' });

const movePage = async (
  api: Api,
  documentId: number,
  target: { projectId?: number; teamId?: number },
) => {
  const page = api.documents({ documentId });
  const { version } = (await page.get()).data!;
  return page.move.post({ ...target, parentId: null, version });
};

// Each request by what it is about, with where it stands.
async function statuses(api: Api) {
  const { items } = (await api['agent-approvals'].get({ query: {} })).data!;
  return Object.fromEntries(items.map((one) => [one.subject!.cards[0].name, one.status]));
}

const runs = () => db.select().from(agentRun).orderBy(asc(agentRun.id));

describe('what an agent asked to approve', () => {
  beforeEach(resetDb);

  async function scheduledApproval() {
    const { asOwner, asAgent, agentId, from, workspaceId } = await setup();
    const schedules = asOwner.projects({ projectKey: 'MKT' })['agent-schedules'];
    const scheduleId = (
      await schedules.post({ agentId, name: 'Daily triage', prompt: 'Review', cron: '0 9 * * *' })
    ).data!.id;
    const schedule = schedules({ scheduleId });
    async function decide(approve: boolean) {
      const issueId = await addIssue(asOwner, 'Task');
      const runId = (await schedule.run.post()).data!.runId;
      await actFor({ initiator: null, runId, projectIds: [from.id] }, () =>
        askToRename(asAgent, issueId),
      );
      await markRunSuccess(runId, 'Asked', null);
      const { items } = (await asOwner['agent-approvals'].get({ query: {} })).data!;
      const request = items.find((item) => item.issue?.id === issueId)!;
      const decision = await asOwner['agent-approvals']({ approvalId: request.id }).decision.post({
        approve,
      });
      expect(decision.status).toBe(200);
      return runId;
    }
    return {
      asOwner,
      asAgent,
      from,
      decide,
      schedule,
      scheduleId,
      workspaceId,
      claim: () => asAgent['agent-runs'].claim.post(),
    };
  }

  for (const approve of [true, false]) {
    it(`keeps the follow-up on its schedule after ${approve ? 'approval' : 'rejection'}`, async () => {
      const { decide, schedule, scheduleId } = await scheduledApproval();
      const runId = await decide(approve);
      const next = (await runs())[1];
      expect(next).toMatchObject({ scheduleId, parentRunId: runId, trigger: 'approval' });
      expect((await schedule.runs.get()).data!.some((r) => r.id === next.id)).toBe(true);
      if (approve) expect((await schedule.runs.cancel.post()).data).toMatchObject({ canceled: 1 });
      await schedule.delete();
      expect(await runs()).toHaveLength(0);
    });
  }

  for (const { first, second } of [
    { first: 'asked', second: 'other' },
    { first: undefined, second: 'other' },
    { first: 'asked', second: undefined },
  ]) {
    it(`resumes only the requesting run's session after a second start (${first}, ${second})`, async () => {
      const { asOwner, asAgent, from, claim, schedule } = await scheduledApproval();
      const issueId = await addIssue(asOwner, 'Task');
      await schedule.run.post();
      const runId = (await claim()).data!.run!.id;
      await actFor({ initiator: null, runId, projectIds: [from.id] }, () =>
        askToRename(asAgent, issueId),
      );
      await asAgent['agent-runs']({ runId }).result.post({ status: 'success', sessionId: first });

      await schedule.run.post();
      const other = (await claim()).data!.run!;
      expect(other.sessionId).toBeNull();
      await asAgent['agent-runs']({ runId: other.id }).result.post(
        second ? { status: 'success', sessionId: second } : { status: 'failed', error: 'Failed' },
      );

      const [request] = (await asOwner['agent-approvals'].get({ query: {} })).data!.items;
      await asOwner['agent-approvals']({ approvalId: request.id }).decision.post({ approve: true });
      const next = (await claim()).data!.run!;
      expect(next.trigger).toBe('approval');
      expect(next.sessionId).toBe(first ?? null);
    });
  }

  it('keeps scheduled follow-ups in the same conversation one at a time', async () => {
    const { decide, claim } = await scheduledApproval();
    await decide(true);
    await decide(false);
    expect((await claim()).data!.run?.id).toBe((await runs())[1].id);
    expect((await claim()).data!.run).toBeNull();
  });

  it('fails a scheduled follow-up in a locked workspace so recovery cannot queue it again', async () => {
    const { decide, claim, workspaceId, schedule } = await scheduledApproval();
    await decide(true);
    await schedule.run.post();
    setWorkspaceLocks({ locked: () => new Set([workspaceId]), message: 'Locked' });
    try {
      expect((await claim()).data!.run).toBeNull();
      expect(await runs()).toMatchObject([
        { trigger: 'manual', status: 'success' },
        { trigger: 'approval', status: 'failed', lastError: 'Locked' },
      ]);
    } finally {
      setWorkspaceLocks();
    }
  });

  it('is canceled when its issue, or a subtask, moves to another project', async () => {
    const { asOwner, asAgent, to } = await setup();
    const issueId = await addIssue(asOwner, 'Moved');
    const subtaskId = await addIssue(asOwner, 'Subtask', issueId);
    const staysId = await addIssue(asOwner, 'Stays');
    for (const id of [issueId, subtaskId, staysId]) await askToRename(asAgent, id);
    expect(await statuses(asOwner)).toEqual({
      Moved: 'pending',
      Subtask: 'pending',
      Stays: 'pending',
    });

    const moved = await asOwner.issues({ issueId }).move.post({ projectId: to.id });
    expect(moved.status).toBe(200);
    expect(await statuses(asOwner)).toEqual({
      Moved: 'canceled',
      Subtask: 'canceled',
      Stays: 'pending',
    });
  });

  it('is canceled when its page, or a subpage, moves to other Docs', async () => {
    const { asOwner, asAgent, from, to } = await setup();
    const page = await addPage(asOwner, 'Moved');
    const subpage = await addPage(asOwner, 'Subpage', page.id);
    const stays = await addPage(asOwner, 'Stays');
    for (const one of [page, subpage, stays]) await askToRewrite(asAgent, one);

    expect((await movePage(asOwner, page.id, { projectId: to.id })).status).toBe(200);
    expect(await statuses(asOwner)).toEqual({
      Moved: 'canceled',
      Subpage: 'canceled',
      Stays: 'pending',
    });
    expect((await movePage(asOwner, stays.id, { teamId: from.teamId })).status).toBe(200);
    expect(await statuses(asOwner)).toMatchObject({ Stays: 'canceled' });
  });

  it('resumes a finished run when a move cancels its last pending request', async () => {
    const { asOwner, asAgent, agentId, from, to } = await setup();
    const stays = await addIssue(asOwner, 'Stays');
    const moved = await addIssue(asOwner, 'Moved');
    const runId = await enqueueAgentRun({
      agentId,
      projectId: from.id,
      issueId: null,
      sourceActivityId: null,
      prompt: 'Rename both issues',
    });
    for (const id of [stays, moved]) {
      await actFor({ initiator: null, runId, projectIds: [from.id] }, () =>
        askToRename(asAgent, id),
      );
    }
    await markRunSuccess(runId, 'Asked', null);
    const { items } = (await asOwner['agent-approvals'].get({ query: {} })).data!;
    const first = items.find((request) => request.issue?.id === stays)!;
    const decision = await asOwner['agent-approvals']({ approvalId: first.id }).decision.post({
      approve: false,
    });
    expect(decision.status).toBe(200);
    expect(await runs()).toHaveLength(1);

    expect((await asOwner.issues({ issueId: moved }).move.post({ projectId: to.id })).status).toBe(
      200,
    );
    expect(await statuses(asOwner)).toEqual({ Stays: 'rejected', Moved: 'canceled' });
    expect(await runs()).toMatchObject([
      { id: runId },
      { parentRunId: runId, trigger: 'approval' },
    ]);
  });

  it('goes on without a page that moved to the Docs of the team', async () => {
    const { asOwner, asAgent, agentId, from } = await setup();
    const page = await addPage(asOwner, 'Plan');
    const issueId = await addIssue(asOwner, 'Fix login');
    const runId = await enqueueAgentRun({
      agentId,
      projectId: from.id,
      issueId: null,
      documentId: page.id,
      sourceActivityId: null,
      prompt: 'Rename the issue',
    });
    await actFor({ initiator: null, runId, projectIds: [from.id] }, () =>
      askToRename(asAgent, issueId),
    );
    await markRunSuccess(runId, 'Asked', null);
    await movePage(asOwner, page.id, { teamId: from.teamId });

    const [request] = (await asOwner['agent-approvals'].get({ query: {} })).data!.items;
    await asOwner['agent-approvals']({ approvalId: request.id }).decision.post({ approve: true });
    expect((await asOwner.issues({ issueId }).get()).data!.title).toBe('New');
    expect((await runs())[1]).toMatchObject({ parentRunId: runId, documentId: null });
  });
});
