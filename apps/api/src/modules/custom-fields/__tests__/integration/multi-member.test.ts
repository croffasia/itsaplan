import { describe, it, expect, beforeEach } from 'bun:test';
import { api, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';

// A multi_member field holds several people or agents on an issue, where a member field
// holds one. PUT /issues/:issueId/fields/:fieldId { userIds } replaces everyone it
// holds; the field's scope decides who may be added, and each person added is told and
// subscribed, the way a member field's one person is.

interface Member {
  api: Api;
  userId: string;
}

async function setup(): Promise<{ owner: Member; second: Member; columnId: number }> {
  const u = await signUpTestUser();
  const owner = authedApi(u.cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  const second = await signUpTestUser();
  const invite = await owner
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: second.email, role: 'member' });
  const asSecond = authedApi(second.cookie);
  await asSecond.invites({ token: invite.data!.token }).accept.post();
  const view = await owner.projects({ projectKey: 'MKT' }).get();
  return {
    owner: { api: owner, userId: u.userId },
    second: { api: asSecond, userId: second.userId },
    columnId: view.data!.columns[0].id,
  };
}

async function createField(
  client: Api,
  fieldType: 'member' | 'multi_member',
  memberScope: 'all' | 'humans' | 'agents' = 'all',
) {
  const res = await client
    .projects({ projectKey: 'MKT' })
    ['custom-fields'].post({ name: 'Assignee 2', fieldType, memberScope });
  return res.data!;
}

async function createIssue(client: Api, columnId: number) {
  return (await client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' }))
    .data!;
}

async function heldBy(client: Api, issueId: number, fieldId: number) {
  const res = await client.issues({ issueId }).get();
  return res.data?.fields.find((f) => f.fieldId === fieldId)?.userIds ?? [];
}

describe('multi_member custom fields', () => {
  beforeEach(resetDb);

  it('holds several people, replaced as a whole, and tells the ones added', async () => {
    const { owner, second, columnId } = await setup();
    const field = await createField(owner.api, 'multi_member');
    const issue = await createIssue(owner.api, columnId);
    const value = owner.api.issues({ issueId: issue.id }).fields({ fieldId: field.id });

    expect((await value.put({ userIds: [owner.userId, second.userId, owner.userId] })).status).toBe(
      200,
    );
    expect((await heldBy(owner.api, issue.id, field.id)).sort()).toEqual(
      [owner.userId, second.userId].sort(),
    );
    const read = await owner.api.issues({ issueId: issue.id }).get();
    expect(read.data!.watchers.map((w) => w.userId)).toContain(second.userId);

    expect((await value.put({ userIds: [second.userId] })).status).toBe(200);
    expect(await heldBy(owner.api, issue.id, field.id)).toEqual([second.userId]);
    const board = await owner.api.projects({ projectKey: 'MKT' }).issues.board.get();
    const entry = board
      .data!.issues.find((i) => i.id === issue.id)!
      .fieldValues.find((v) => v.fieldId === field.id);
    expect(entry?.userIds).toEqual([second.userId]);
  });

  it.each([
    { case: 'is not a member of the project', who: 'outsider', scope: 'all' },
    { case: 'is an agent in a field for people', who: 'agent', scope: 'humans' },
  ] as const)('refuses someone who $case', async ({ who, scope }) => {
    const { owner, columnId } = await setup();
    const field = await createField(owner.api, 'multi_member', scope);
    const issue = await createIssue(owner.api, columnId);
    const userId =
      who === 'outsider'
        ? (await signUpTestUser()).userId
        : (await createAgent(owner.api, 'MKT', { name: 'Bot', username: 'bot', kind: 'external' }))
            .data!.agent.userId;

    const res = await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ userIds: [owner.userId, userId] });

    expect(res.status).toBe(400);
    expect(await heldBy(owner.api, issue.id, field.id)).toEqual([]);
  });

  it('keeps the person and the scope when a member field becomes a multi_member one', async () => {
    const { owner, second, columnId } = await setup();
    const field = await createField(owner.api, 'member', 'humans');
    const issue = await createIssue(owner.api, columnId);
    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ value: second.userId });

    const updated = await owner.api
      .projects({ projectKey: 'MKT' })
      ['custom-fields']({ fieldId: field.id })
      .patch({ fieldType: 'multi_member' });

    expect(updated.status).toBe(200);
    expect(updated.data?.memberScope).toBe('humans');
    expect(await heldBy(owner.api, issue.id, field.id)).toEqual([second.userId]);
  });

  it.each([
    { case: 'on its own', from: 'multi_member', patch: { memberScope: 'humans' } },
    {
      case: 'as a member field becomes multi_member',
      from: 'member',
      patch: { fieldType: 'multi_member', memberScope: 'humans' },
    },
  ] as const)(
    'drops the agents when the scope narrows to people $case',
    async ({ from, patch }) => {
      const { owner, columnId } = await setup();
      const agent = await createAgent(owner.api, 'MKT', {
        name: 'Bot',
        username: 'bot',
        kind: 'external',
      });
      const agentId = agent.data!.agent.userId;
      const field = await createField(owner.api, from);
      const issue = await createIssue(owner.api, columnId);
      const value = owner.api.issues({ issueId: issue.id }).fields({ fieldId: field.id });
      await (from === 'member'
        ? value.put({ value: agentId })
        : value.put({ userIds: [owner.userId, agentId] }));

      await owner.api
        .projects({ projectKey: 'MKT' })
        ['custom-fields']({ fieldId: field.id })
        .patch(patch);

      expect(await heldBy(owner.api, issue.id, field.id)).toEqual(
        from === 'member' ? [] : [owner.userId],
      );
    },
  );

  it.each([
    { case: 'one of its people', who: 'second', shown: true },
    { case: 'someone it does not hold', who: 'nobody', shown: false },
  ] as const)('finds an issue in a shared view by $case', async ({ who, shown }) => {
    const { owner, second, columnId } = await setup();
    const field = await createField(owner.api, 'multi_member');
    const issue = await createIssue(owner.api, columnId);
    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ userIds: [owner.userId, second.userId] });
    const values = [who === 'second' ? second.userId : 'nobody'];
    const view = await owner.api.projects({ projectKey: 'MKT' }).views.post({
      name: 'Theirs',
      filters: { conditions: [{ id: 'c1', field: `cf:${field.id}`, op: 'is', values }] },
    });
    const token = (await owner.api.views({ viewId: view.data!.id }).share.post()).data!.token;

    const shared = await api.share.view({ token }).get();
    const ids = shared.data.issues.map((i: { id: number }) => i.id);

    expect(ids.includes(issue.id)).toBe(shown);
  });

  it('keeps only the people who are members of the project an issue moves to', async () => {
    const { owner, second, columnId } = await setup();
    const field = await createField(owner.api, 'multi_member');
    const issue = await createIssue(owner.api, columnId);
    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ userIds: [owner.userId, second.userId] });
    await createProject(owner.api, { key: 'OPS', name: 'Operations' });
    await owner.api
      .projects({ projectKey: 'OPS' })
      ['custom-fields'].post({ name: 'Assignee 2', fieldType: 'multi_member', memberScope: 'all' });
    const ops = await owner.api.projects({ projectKey: 'OPS' }).get();

    const moved = await owner.api
      .issues({ issueId: issue.id })
      .move.post({ projectId: ops.data!.project.id });

    expect(moved.status).toBe(200);
    const opsField = (
      await owner.api.projects({ projectKey: 'OPS' })['custom-fields'].get()
    ).data!.find((f) => f.name === 'Assignee 2')!;
    expect(await heldBy(owner.api, issue.id, opsField.id)).toEqual([owner.userId]);
  });

  it('merges two fields of the same name into one when an issue moves', async () => {
    const { owner, columnId } = await setup();
    const first = await createField(owner.api, 'multi_member');
    const second = await createField(owner.api, 'multi_member');
    const issue = await createIssue(owner.api, columnId);
    for (const field of [first, second]) {
      await owner.api
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ userIds: [owner.userId] });
    }
    await createProject(owner.api, { key: 'OPS', name: 'Operations' });
    const opsField = (
      await owner.api.projects({ projectKey: 'OPS' })['custom-fields'].post({
        name: 'Assignee 2',
        fieldType: 'multi_member',
        memberScope: 'all',
      })
    ).data!;
    const ops = await owner.api.projects({ projectKey: 'OPS' }).get();

    const moved = await owner.api
      .issues({ issueId: issue.id })
      .move.post({ projectId: ops.data!.project.id });

    expect(moved.status).toBe(200);
    expect(await heldBy(owner.api, issue.id, opsField.id)).toEqual([owner.userId]);
  });

  it('moves the revision of the board when the people it holds change', async () => {
    const { owner, second, columnId } = await setup();
    const field = await createField(owner.api, 'multi_member');
    const issue = await createIssue(owner.api, columnId);
    const projectId = (await owner.api.projects({ projectKey: 'MKT' }).get()).data!.project.id;
    const scope = `board:${projectId}`;
    const rev = async () =>
      (await owner.api.sync.rev.get({ query: { scopes: scope } })).data!.revs[scope];
    const value = owner.api.issues({ issueId: issue.id }).fields({ fieldId: field.id });
    const before = await rev();

    await value.put({ userIds: [owner.userId, second.userId] });
    const added = await rev();
    expect(added).not.toBe(before);
    await value.put({ userIds: [] });
    expect(await rev()).not.toBe(added);
  });
});
