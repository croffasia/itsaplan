import { beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { asc } from 'drizzle-orm';
import { createAgent } from '#tests/helpers/agents';
import { apiKeyApi, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { actFor } from '../../../core/run-initiator';
import { enqueueAgentRun, markRunSuccess } from '../../../core/run-queue';

// An issue or a page that leaves its project while an agent waits for a decision about it.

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
  return { asOwner, asAgent: apiKeyApi(apiKey!), agentId: agent.id, from, to };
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
