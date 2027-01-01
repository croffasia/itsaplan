import { describe, it, expect, beforeEach } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { joinProject } from '#tests/helpers/members';
import { resetDb } from '#tests/helpers/db';
import { ensureThread, buildMemory } from '../../runtime/memory';
import { createAgent } from '#tests/helpers/agents';
import { runThreadId } from '../../runtime/thread-ids';

// Agent conversation threads live in Mastra's tables, which carry no foreign key of
// ours, so they are deleted explicitly when what they are bound to goes away: the
// agent, its project, the issue, the page, the initiative, the schedule, or the account
// that owns them. Archiving an issue is reversible and drops none of them.
//
// The runtime is not exercised — a live model call would be needed to produce a thread
// — so threads are seeded through the memory module the same way a run creates them.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  return { owner, asOwner, columnId: view.data!.columns[0].id, teamId: project.data!.teamId };
}

// The agent routes of the team the project belongs to, which is where agents live.
const agents = (api: Api, teamId: number) => api.teams({ teamId })['ai-agents'];

async function createInternalAgent(asOwner: Api, name: string, username: string) {
  const res = await createAgent(asOwner, 'MKT', { name, username, kind: 'internal' });
  return res.data!.agent;
}

async function createIssue(asOwner: Api, columnId: number, title: string, parentId?: number) {
  const res = await asOwner
    .projects({ projectKey: 'MKT' })
    .issues.post({ columnId, title, parentId });
  return res.data!;
}

async function setupStatusRun() {
  const { asOwner, columnId } = await setup();
  const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
  const schedules = asOwner.projects({ projectKey: 'MKT' })['agent-schedules'];
  const created = await schedules.post({
    agentId: agent.id,
    name: 'Review',
    type: 'status',
    columnId,
  });
  const scheduleId = created.data!.id;
  const issue = await createIssue(asOwner, columnId, 'Ship it');
  const [run] = await db.select().from(agentRun).where(eq(agentRun.scheduleId, scheduleId));
  expect(run).toMatchObject({ trigger: 'status', issueId: issue.id });
  return { asOwner, agent, issue, schedules, scheduleId, run };
}

async function seedChatThread(
  threadId: string,
  resourceId: string,
  agent: { id: number; projects: { id: number }[] },
) {
  await ensureThread(
    threadId,
    resourceId,
    { agentId: agent.id, projectId: agent.projects[0].id, kind: 'chat' },
    'chat',
  );
}

async function seedIssueThread(agent: { id: number; projects: { id: number }[] }, issueId: number) {
  const threadId = `issue:${issueId}:${agent.projects[0].id}:${agent.id}`;
  await ensureThread(
    threadId,
    'agent-bot',
    { agentId: agent.id, projectId: agent.projects[0].id, kind: 'run', issueId },
    'run',
  );
  return threadId;
}

async function seedScheduleThread(
  agent: { id: number; projects: { id: number }[] },
  scheduleId: number,
) {
  const threadId = `schedule:${scheduleId}:${agent.id}`;
  await ensureThread(
    threadId,
    'agent-bot',
    { agentId: agent.id, projectId: agent.projects[0].id, kind: 'run', scheduleId },
    'run',
  );
  return threadId;
}

async function seedRunThread(threadId: string, agent: { id: number; projects: { id: number }[] }) {
  await ensureThread(
    threadId,
    'agent-bot',
    { agentId: agent.id, projectId: agent.projects[0].id, kind: 'run' },
    'run',
  );
  await seedMessage(threadId, 'agent-bot');
}

const memory = () => buildMemory(20);

async function threadExists(threadId: string): Promise<boolean> {
  return (await memory().getThreadById({ threadId })) != null;
}

// Messages of a deleted thread cannot be read through the memory API (it resolves the
// thread first), so they are counted in Mastra's own table.
async function messageCount(threadId: string): Promise<number> {
  const rows = (await db.execute(
    sql`SELECT count(*)::int AS n FROM mastra_messages WHERE thread_id = ${threadId}`,
  )) as unknown as Array<{ n: number }>;
  return rows[0].n;
}

// Adds one message so the delete is seen to take the transcript with it.
async function seedMessage(threadId: string, resourceId: string) {
  await memory().saveMessages({
    messages: [
      {
        id: crypto.randomUUID(),
        role: 'user' as const,
        type: 'text' as const,
        threadId,
        resourceId,
        createdAt: new Date(),
        content: { format: 2 as const, parts: [{ type: 'text' as const, text: 'hi' }] },
      },
    ],
  });
}

describe('agent thread cleanup', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("deletes an agent's chat and run threads with their messages", async () => {
    const { owner, asOwner, columnId, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const other = await createInternalAgent(asOwner, 'Other Bot', 'other');
    const issue = await createIssue(asOwner, columnId, 'Ship it');
    await seedChatThread(`chat:${agent.id}:${owner.userId}:t1`, owner.userId, agent);
    const runThread = await seedIssueThread(agent, issue.id);
    await seedMessage(runThread, 'agent-bot');
    expect(await messageCount(runThread)).toBe(1);
    await seedChatThread(`chat:${other.id}:${owner.userId}:t1`, owner.userId, other);

    const res = await agents(asOwner, teamId)({ agentId: agent.id }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(`chat:${agent.id}:${owner.userId}:t1`)).toBe(false);
    expect(await threadExists(runThread)).toBe(false);
    expect(await messageCount(runThread)).toBe(0);
    // Another agent's threads are untouched.
    expect(await threadExists(`chat:${other.id}:${owner.userId}:t1`)).toBe(true);
  });

  it("deletes the threads of a project's agents and their stars when the project is deleted", async () => {
    const { owner, asOwner, columnId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const issue = await createIssue(asOwner, columnId, 'Ship it');
    const chatThread = `chat:${agent.id}:${owner.userId}:t1`;
    await seedChatThread(chatThread, owner.userId, agent);
    const runThread = await seedIssueThread(agent, issue.id);
    const star = await asOwner
      .projects({ projectKey: 'MKT' })
      ['ai-agents']({ agentId: agent.id })
      .threads({ threadId: chatThread })
      .favorite.put();
    expect(star.status).toBe(204);

    const res = await asOwner.projects({ projectKey: 'MKT' }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(chatThread)).toBe(false);
    expect(await threadExists(runThread)).toBe(false);
    // The agent outlives the project, so no cascade deletes its star.
    const stars = (await db.execute(
      sql`SELECT count(*)::int AS n FROM agent_chat_favorite WHERE thread_id = ${chatThread}`,
    )) as unknown as Array<{ n: number }>;
    expect(stars[0].n).toBe(0);
  });

  it("deletes a schedule's run thread when the schedule is deleted", async () => {
    const { asOwner } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const schedules = asOwner.projects({ projectKey: 'MKT' })['agent-schedules'];
    const created = await schedules.post({
      agentId: agent.id,
      name: 'Daily digest',
      prompt: 'Summarise the board',
      cron: '0 9 * * *',
    });
    const scheduleId = created.data!.id;
    const thread = await seedScheduleThread(agent, scheduleId);
    await seedMessage(thread, 'agent-bot');

    const res = await schedules({ scheduleId }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(thread)).toBe(false);
    expect(await messageCount(thread)).toBe(0);
  });

  it('keeps a shared issue thread when the status schedule that started it is deleted', async () => {
    const { asOwner, agent, issue, schedules, scheduleId, run } = await setupStatusRun();

    // A status run could create a thread with both bindings before a mention continued it.
    const { threadId, agentId, projectId } = run;
    await memory().createThread({
      threadId,
      resourceId: 'agent-bot',
      metadata: { agentId, projectId, kind: 'run', issueId: issue.id, scheduleId },
      title: 'Review',
      saveThread: true,
    });
    await seedMessage(threadId, 'agent-bot');
    const mentionThread = await seedIssueThread(agent, issue.id);
    expect(mentionThread).toBe(threadId);
    await seedMessage(mentionThread, 'agent-bot');

    expect((await schedules({ scheduleId }).delete()).status).toBe(204);
    expect(await threadExists(threadId)).toBe(true);
    expect(await messageCount(threadId)).toBe(2);

    expect((await asOwner.issues({ issueId: issue.id }).delete()).status).toBe(204);
    expect(await threadExists(threadId)).toBe(false);
    expect(await messageCount(threadId)).toBe(0);
  });

  it('binds a new status thread to the issue alone', async () => {
    const { issue, scheduleId, run } = await setupStatusRun();
    const { threadId, agentId, projectId } = run;
    await ensureThread(
      threadId,
      'agent-bot',
      { agentId, projectId, kind: 'run', issueId: issue.id, scheduleId },
      'Review',
    );
    const thread = await memory().getThreadById({ threadId });
    expect(thread?.metadata).toEqual({ agentId, projectId, kind: 'run', issueId: issue.id });
  });

  it("deletes a page's run threads with their messages when it is deleted", async () => {
    const { asOwner } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const documents = asOwner.projects({ projectKey: 'MKT' }).documents;
    const page = (await documents.post({ title: 'Plan' })).data!;
    const other = (await documents.post({ title: 'Keep' })).data!;
    const doomed = runThreadId({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      documentId: page.id,
    });
    const kept = runThreadId({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      documentId: other.id,
    });
    await seedRunThread(doomed, agent);
    await seedRunThread(kept, agent);

    // Only an archived page can be deleted.
    const api = asOwner.documents({ documentId: page.id });
    const archived = (await api.archive.post({ version: page.version })).data!;
    const res = await api.delete({}, { query: { version: archived.version } });
    expect(res.status).toBe(204);

    expect(await threadExists(doomed)).toBe(false);
    expect(await messageCount(doomed)).toBe(0);
    expect(await threadExists(kept)).toBe(true);
  });

  it("deletes an initiative's run threads with their messages when it is deleted", async () => {
    const { asOwner } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const initiatives = asOwner.projects({ projectKey: 'MKT' }).initiatives;
    const initiativeId = (await initiatives.post({ title: 'Launch' })).data!.id;
    const otherId = (await initiatives.post({ title: 'Keep' })).data!.id;
    const doomed = runThreadId({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      initiativeId,
    });
    const kept = runThreadId({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      initiativeId: otherId,
    });
    await seedRunThread(doomed, agent);
    await seedRunThread(kept, agent);

    const res = await asOwner.initiatives({ initiativeId }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(doomed)).toBe(false);
    expect(await messageCount(doomed)).toBe(0);
    expect(await threadExists(kept)).toBe(true);
  });

  it("deletes a person's conversations when their account is deleted", async () => {
    const { owner, asOwner } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const person = await signUpTestUser({ name: 'Person' });
    const doomed = `chat:${agent.id}:${person.userId}:t1`;
    const kept = `chat:${agent.id}:${owner.userId}:t1`;
    await seedChatThread(doomed, person.userId, agent);
    await seedChatThread(kept, owner.userId, agent);
    await seedMessage(doomed, person.userId);

    const res = await asOwner.god.users({ userId: person.userId }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(doomed)).toBe(false);
    expect(await messageCount(doomed)).toBe(0);
    expect(await threadExists(kept)).toBe(true);
  });

  it("deletes the run threads of a person's private pages when their account is deleted", async () => {
    const { asOwner } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const person = await joinProject(asOwner, 'MKT', { name: 'Person' });
    const pages = person.api.projects({ projectKey: 'MKT' }).documents;
    const draft = (await pages.post({ title: 'Draft', isPrivate: true })).data!;
    const handbook = (await pages.post({ title: 'Handbook' })).data!;
    const threadOf = (documentId: number) =>
      runThreadId({ agentId: agent.id, projectId: agent.projects[0].id, documentId });
    await seedRunThread(threadOf(draft.id), agent);
    await seedRunThread(threadOf(handbook.id), agent);

    const res = await asOwner.god.users({ userId: person.userId }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(threadOf(draft.id))).toBe(false);
    expect(await messageCount(threadOf(draft.id))).toBe(0);
    // A public page stays without an owner, and so does its thread.
    expect(await threadExists(threadOf(handbook.id))).toBe(true);
  });

  it("keeps an issue's run threads when it is archived", async () => {
    const { asOwner, columnId } = await setup();
    const a = await createInternalAgent(asOwner, 'Bot A', 'bota');
    const b = await createInternalAgent(asOwner, 'Bot B', 'botb');
    const issue = await createIssue(asOwner, columnId, 'Ship it');
    const threadA = await seedIssueThread(a, issue.id);
    const threadB = await seedIssueThread(b, issue.id);
    await seedMessage(threadA, 'agent-bot');

    const res = await asOwner.issues({ issueId: issue.id }).archive.post();
    expect(res.status).toBe(200);

    expect(await threadExists(threadA)).toBe(true);
    expect(await threadExists(threadB)).toBe(true);
    expect(await messageCount(threadA)).toBe(1);
  });

  it("deletes an issue's run threads with their messages when it is deleted", async () => {
    const { asOwner, columnId } = await setup();
    const a = await createInternalAgent(asOwner, 'Bot A', 'bota');
    const b = await createInternalAgent(asOwner, 'Bot B', 'botb');
    const issue = await createIssue(asOwner, columnId, 'Ship it');
    const other = await createIssue(asOwner, columnId, 'Keep it');
    const threadA = await seedIssueThread(a, issue.id);
    const threadB = await seedIssueThread(b, issue.id);
    const kept = await seedIssueThread(a, other.id);
    await seedMessage(threadA, 'agent-bot');

    const res = await asOwner.issues({ issueId: issue.id }).delete();
    expect(res.status).toBe(204);

    expect(await threadExists(threadA)).toBe(false);
    expect(await threadExists(threadB)).toBe(false);
    expect(await messageCount(threadA)).toBe(0);
    expect(await threadExists(kept)).toBe(true);
  });

  it('deletes the run threads of the issues a bulk delete removes', async () => {
    const { asOwner, columnId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const first = await createIssue(asOwner, columnId, 'First');
    const second = await createIssue(asOwner, columnId, 'Second');
    const other = await createIssue(asOwner, columnId, 'Keep it');
    const threads = [
      await seedIssueThread(agent, first.id),
      await seedIssueThread(agent, second.id),
    ];
    const kept = await seedIssueThread(agent, other.id);

    const res = await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.bulk.delete.post({ ids: [first.id, second.id] });
    expect(res.status).toBe(200);

    for (const thread of threads) expect(await threadExists(thread)).toBe(false);
    expect(await threadExists(kept)).toBe(true);
  });

  it('deletes the run threads of the subtasks a delete cascades to', async () => {
    const { asOwner, columnId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const parent = await createIssue(asOwner, columnId, 'Parent');
    const subtask = await createIssue(asOwner, columnId, 'Subtask', parent.id);
    const thread = await seedIssueThread(agent, subtask.id);

    const res = await asOwner
      .issues({ issueId: parent.id })
      .delete(undefined, { query: { subtasks: 'cascade' } });
    expect(res.status).toBe(204);

    expect(await threadExists(thread)).toBe(false);
  });

  it('deletes the run threads of the issues a deleted column takes with it', async () => {
    const { asOwner } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const columns = asOwner.projects({ projectKey: 'MKT' }).columns;
    const doomed = (await columns.post({ name: 'Doomed', stateType: 'started' })).data!;
    const issue = await createIssue(asOwner, doomed.id, 'Ship it');
    const thread = await seedIssueThread(agent, issue.id);

    const res = await columns({ columnId: doomed.id }).delete({ mode: 'delete' });
    expect(res.status).toBe(204);

    expect(await threadExists(thread)).toBe(false);
  });

  it('keeps the run threads of the issues a deleted column moves elsewhere', async () => {
    const { asOwner, columnId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Design Bot', 'design');
    const columns = asOwner.projects({ projectKey: 'MKT' }).columns;
    const doomed = (await columns.post({ name: 'Doomed', stateType: 'started' })).data!;
    const issue = await createIssue(asOwner, doomed.id, 'Ship it');
    const thread = await seedIssueThread(agent, issue.id);

    const res = await columns({ columnId: doomed.id }).delete({
      mode: 'move',
      targetColumnId: columnId,
    });
    expect(res.status).toBe(204);

    expect(await threadExists(thread)).toBe(true);
  });
});
