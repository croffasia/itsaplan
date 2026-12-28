import { describe, it, expect, beforeEach } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// A project can require closed checklists before an issue completes: with the setting
// on, a move into a completed column is refused with 409 / checklist_open while one of
// the issue's checklist items is open. The check is in the store, so the board, the
// REST API and the MCP tools all hit it; automations leave the issue where it is.

async function setupProject() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { asOwner };
}

async function columnByName(client: Api, name: string, projectKey = 'MKT') {
  const view = await client.projects({ projectKey }).get();
  return view.data!.columns.find((c) => c.name === name)!;
}

function setGate(client: Api, requireClosedChecklists: boolean, projectKey = 'MKT') {
  return client.projects({ projectKey }).settings.checklists.patch({ requireClosedChecklists });
}

// An issue in `columnId` with one checklist holding the given items, all open.
async function issueWithItems(client: Api, columnId: number, items: string[], title = 'Task') {
  const issue = (await client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title }))
    .data!;
  const checklist = (
    await client.issues({ issueId: issue.id }).checklists.post({ title: 'Acceptance' })
  ).data!;
  const added = await client.checklists({ checklistId: checklist.id }).items.batch.post({
    items: items.map((content) => ({ content })),
  });
  return { issue, itemIds: added.data!.map((item) => item.id) };
}

describe('closed checklists before completion', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('setting', () => {
    it('is off on a new project and is turned on from the settings route', async () => {
      const { asOwner } = await setupProject();
      expect((await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project).toMatchObject({
        requireClosedChecklists: false,
      });

      const res = await setGate(asOwner, true);
      expect(res.status).toBe(200);
      expect(res.data).toEqual({ requireClosedChecklists: true });
      expect((await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project).toMatchObject({
        requireClosedChecklists: true,
      });
    });

    it('survives a project copy', async () => {
      const { asOwner } = await setupProject();
      await setGate(asOwner, true);

      await asOwner.projects({ projectKey: 'MKT' }).copy.post({ key: 'COPY', name: 'Copy' });
      expect((await asOwner.projects({ projectKey: 'COPY' }).get()).data!.project).toMatchObject({
        requireClosedChecklists: true,
      });
    });

    it('needs workflow_config edit', async () => {
      const { asOwner } = await setupProject();
      const member = await addProjectMember(asOwner, 'MKT');
      expect((await setGate(member, true)).status).toBe(403);

      const role = await createRole(asOwner, 'MKT', {
        name: 'Planner',
        permissions: { work_items: { read: true }, workflow_config: { read: true, edit: true } },
      });
      const planner = await addProjectMember(asOwner, 'MKT', role.data!.id);
      expect((await setGate(planner, true)).status).toBe(200);
    });

    it('rejects a body without the flag', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        // @ts-expect-error the flag is required
        .settings.checklists.patch({});
      expect(res.status).toBe(400);
    });
  });

  describe('single move', () => {
    it('refuses a move into a completed column and names the open items', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass', 'Docs']);
      await asOwner.checklists.items({ itemId: itemIds[0] }).patch({ done: true });
      await setGate(asOwner, true);

      const res = await asOwner.issues({ issueId: issue.id }).patch({ columnId: done.id });
      expect(res.status).toBe(409);
      expect(res.error?.value).toMatchObject({
        code: 'checklist_open',
        columnId: done.id,
        readyIds: [],
        issues: [
          {
            id: issue.id,
            identifier: issue.identifier,
            title: 'Task',
            checklists: [
              {
                title: 'Acceptance',
                items: [
                  { id: itemIds[0], content: 'Tests pass', done: true },
                  { id: itemIds[1], content: 'Docs', done: false },
                ],
              },
            ],
          },
        ],
      });
      const message = (res.error?.value as { error: string }).error;
      expect(message).toContain(`${issue.identifier} "Acceptance": Docs`);
      expect(message).not.toContain('Tests pass');
      expect((await asOwner.issues({ issueId: issue.id }).get()).data?.columnId).toBe(todo.id);
    });

    it('allows the move once every item is ticked', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
      await setGate(asOwner, true);
      await asOwner.checklists.items({ itemId: itemIds[0] }).patch({ done: true });

      const res = await asOwner.issues({ issueId: issue.id }).patch({ columnId: done.id });
      expect(res.status).toBe(200);
      expect(res.data?.columnId).toBe(done.id);
    });

    it('allows open items while the setting is off', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue } = await issueWithItems(asOwner, todo.id, ['Tests pass']);

      const res = await asOwner.issues({ issueId: issue.id }).patch({ columnId: done.id });
      expect(res.status).toBe(200);
    });

    it('is not enforced while checklists are turned off', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
      await setGate(asOwner, true);
      await asOwner
        .projects({ projectKey: 'MKT' })
        .settings.patch({ features: { checklists: false } });

      const res = await asOwner.issues({ issueId: issue.id }).patch({ columnId: done.id });
      expect(res.status).toBe(200);
    });

    it('leaves moves into other state types alone', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const progress = await columnByName(asOwner, 'In Progress');
      const canceled = await columnByName(asOwner, 'Canceled');
      const { issue } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
      await setGate(asOwner, true);

      expect(
        (await asOwner.issues({ issueId: issue.id }).patch({ columnId: progress.id })).status,
      ).toBe(200);
      expect(
        (await asOwner.issues({ issueId: issue.id }).patch({ columnId: canceled.id })).status,
      ).toBe(200);
    });

    it('allows a move between two completed columns', async () => {
      const { asOwner } = await setupProject();
      const done = await columnByName(asOwner, 'Done');
      const released = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .columns.post({ name: 'Released', stateType: 'completed' })
      ).data!;
      const { issue } = await issueWithItems(asOwner, done.id, ['Tests pass']);
      await setGate(asOwner, true);

      const res = await asOwner.issues({ issueId: issue.id }).patch({ columnId: released.id });
      expect(res.status).toBe(200);
    });
  });

  it('refuses a bulk move before writing any of it', async () => {
    const { asOwner } = await setupProject();
    const todo = await columnByName(asOwner, 'Todo');
    const done = await columnByName(asOwner, 'Done');
    const ready = (
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: todo.id, title: 'Ready' })
    ).data!;
    const { issue } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
    await setGate(asOwner, true);

    const res = await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.bulk.patch({ ids: [ready.id, issue.id], patch: { columnId: done.id } });
    expect(res.status).toBe(409);
    expect(res.error?.value).toMatchObject({
      code: 'checklist_open',
      issues: [{ id: issue.id }],
      readyIds: [ready.id],
    });
    expect((await asOwner.issues({ issueId: ready.id }).get()).data?.columnId).toBe(todo.id);
  });

  describe('tick and move', () => {
    function complete(client: Api, ids: number[], columnId: number, itemIds: number[]) {
      return client
        .projects({ projectKey: 'MKT' })
        .issues.bulk.complete.post({ ids, columnId, itemIds });
    }

    it('ticks the items and moves the issues', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass', 'Docs']);
      await setGate(asOwner, true);

      const res = await complete(asOwner, [issue.id], done.id, itemIds);
      expect(res.status).toBe(200);
      expect(res.data).toEqual({ updated: 1 });
      const after = (await asOwner.issues({ issueId: issue.id }).get()).data!;
      expect(after.columnId).toBe(done.id);
      expect(after.checklists[0].items.every((item) => item.done)).toBe(true);
    });

    it('keeps the ticks and refuses the move while an item is left open', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass', 'Docs']);
      await setGate(asOwner, true);

      const res = await complete(asOwner, [issue.id], done.id, [itemIds[0]]);
      expect(res.status).toBe(409);
      expect(res.error?.value).toMatchObject({ code: 'checklist_open' });
      const after = (await asOwner.issues({ issueId: issue.id }).get()).data!;
      expect(after.columnId).toBe(todo.id);
      expect(after.checklists[0].items.map((item) => item.done)).toEqual([true, false]);
    });

    it('refuses an empty list of issues', async () => {
      const { asOwner } = await setupProject();
      const done = await columnByName(asOwner, 'Done');
      expect((await complete(asOwner, [], done.id, [])).status).toBe(400);
    });

    it('refuses an item of an issue it does not move', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
      const other = await issueWithItems(asOwner, todo.id, ['Docs'], 'Other');

      const res = await complete(asOwner, [issue.id], done.id, other.itemIds);
      expect(res.status).toBe(400);
      const untouched = (await asOwner.issues({ issueId: other.issue.id }).get()).data!;
      expect(untouched.checklists[0].items[0].done).toBe(false);
    });

    it('needs work_items edit', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
      const role = await createRole(asOwner, 'MKT', {
        name: 'Reader',
        permissions: { work_items: { read: true } },
      });
      const reader = await addProjectMember(asOwner, 'MKT', role.data!.id);

      expect((await complete(reader, [issue.id], done.id, itemIds)).status).toBe(403);
    });

    it('is closed while checklists are turned off', async () => {
      const { asOwner } = await setupProject();
      const todo = await columnByName(asOwner, 'Todo');
      const done = await columnByName(asOwner, 'Done');
      const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
      await asOwner
        .projects({ projectKey: 'MKT' })
        .settings.patch({ features: { checklists: false } });

      expect((await complete(asOwner, [issue.id], done.id, itemIds)).status).toBe(403);
      const after = (await asOwner.issues({ issueId: issue.id }).get()).data!;
      expect(after.checklists[0].items[0].done).toBe(false);
    });
  });

  it('carries each issue with its checklists on the board', async () => {
    const { asOwner } = await setupProject();
    const todo = await columnByName(asOwner, 'Todo');
    const { issue, itemIds } = await issueWithItems(asOwner, todo.id, ['Tests pass']);

    const board = await asOwner.projects({ projectKey: 'MKT' }).issues.board.get();
    expect(board.data!.issues.find((row) => row.id === issue.id)).toMatchObject({
      checklists: [{ title: 'Acceptance', items: [{ id: itemIds[0], done: false }] }],
    });
  });

  // The parent follows its last subtask into Done. With open items on the parent the
  // automation leaves it put, and the subtask's own move still succeeds.
  it('leaves the parent put when the subtask automation would complete it', async () => {
    const { asOwner } = await setupProject();
    const todo = await columnByName(asOwner, 'Todo');
    const done = await columnByName(asOwner, 'Done');
    await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.subtasks.patch({ completeParent: true, closeSubtasks: false });
    const { issue: parent } = await issueWithItems(asOwner, todo.id, ['Tests pass'], 'Parent');
    const sub = (
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: todo.id, title: 'Sub', parentId: parent.id })
    ).data!;
    await setGate(asOwner, true);

    const moved = await asOwner.issues({ issueId: sub.id }).patch({ columnId: done.id });
    expect(moved.status).toBe(200);
    expect((await asOwner.issues({ issueId: parent.id }).get()).data?.columnId).toBe(todo.id);
  });

  it("checks the target project's setting on a move to another project", async () => {
    const { asOwner } = await setupProject();
    const todo = await columnByName(asOwner, 'Todo');
    const other = (await createProject(asOwner, { key: 'OPS', name: 'Ops' })).data!;
    const otherDone = await columnByName(asOwner, 'Done', 'OPS');
    const { issue } = await issueWithItems(asOwner, todo.id, ['Tests pass']);
    await setGate(asOwner, true, 'OPS');

    const res = await asOwner
      .issues({ issueId: issue.id })
      .move.post({ projectId: other.id, columnId: otherDone.id });
    expect(res.status).toBe(409);
    expect(res.error?.value).toMatchObject({ code: 'checklist_open' });
  });
});
