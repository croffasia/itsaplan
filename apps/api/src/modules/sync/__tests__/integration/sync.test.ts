import { describe, it, expect, beforeEach } from 'bun:test';
import { api, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';
import { setScopeKinds } from '../../service';

// GET /sync/rev is the one poll behind live refresh: it answers with the change
// marker of every scope a client watches. The markers are written by database
// triggers, so what these tests really check is that each write reaches the scope
// that shows it — and that a scope of a project the caller is not in stays silent.

interface Setup {
  asOwner: Api;
  userId: string;
  projectId: number;
  columnId: number;
}

async function setup(key = 'MKT'): Promise<Setup> {
  const u = await signUpTestUser();
  const asOwner = authedApi(u.cookie);
  await createProject(asOwner, { key, name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: key }).get();
  return {
    asOwner,
    userId: u.userId,
    projectId: view.data!.project.id,
    columnId: view.data!.columns[0].id,
  };
}

function createIssue(client: Api, columnId: number, patch: Record<string, unknown> = {}) {
  return client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task', ...patch });
}

// Adds a member to MKT through the real invite flow.
async function addMember(asOwner: Api): Promise<{ userId: string; api: Api }> {
  const user = await signUpTestUser();
  const invite = await asOwner
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: user.email, role: 'member' });
  const api = authedApi(user.cookie);
  await api.invites({ token: invite.data!.token }).accept.post();
  return { userId: user.userId, api };
}

async function revs(client: Api, scopes: string): Promise<Record<string, string>> {
  const res = await client.sync.rev.get({ query: { scopes } });
  expect(res.status).toBe(200);
  return res.data!.revs;
}

async function rev(client: Api, scope: string): Promise<string> {
  return (await revs(client, scope))[scope];
}

describe('sync', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('scopes', () => {
    it('reads several scopes in one request', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const all = await revs(asOwner, `board:${projectId},issue:${issue.id},inbox:${projectId}`);
      expect(Object.keys(all).sort()).toEqual(
        [`board:${projectId}`, `inbox:${projectId}`, `issue:${issue.id}`].sort(),
      );
    });

    it('reads a scope nothing has touched yet as "0"', async () => {
      const { asOwner, projectId } = await setup();
      expect(await rev(asOwner, `inbox:${projectId}`)).toBe('0');
    });

    it('rejects an unknown scope kind', async () => {
      const { asOwner, projectId } = await setup();
      const res = await asOwner.sync.rev.get({ query: { scopes: `widget:${projectId}` } });
      expect(res.status).toBe(400);
    });

    it('rejects a scope without a numeric id', async () => {
      const { asOwner } = await setup();
      const res = await asOwner.sync.rev.get({ query: { scopes: 'board:abc' } });
      expect(res.status).toBe(400);
    });

    it('rejects a kind that is only an inherited property name', async () => {
      const { asOwner } = await setup();
      const res = await asOwner.sync.rev.get({ query: { scopes: '__proto__:1' } });
      expect(res.status).toBe(400);
    });

    it('reads a kind an extension adds, under the resource it names, until it is taken away', async () => {
      const { asOwner, projectId, columnId } = await setup();
      await createIssue(asOwner, columnId);
      const { userId, api: asMember } = await addMember(asOwner);
      setScopeKinds({ items: { key: (id) => `board:${id}`, resource: 'work_items' } });
      try {
        const board = await rev(asMember, `board:${projectId}`);
        expect(board).not.toBe('0');
        expect(await rev(asMember, `items:${projectId}`)).toBe(board);

        const role = (await createRole(asOwner, 'MKT', { name: 'Guest', permissions: {} })).data!;
        await asOwner
          .projects({ projectKey: 'MKT' })
          .members({ userId })
          .patch({ role: 'member', roleId: role.id });
        expect(await rev(asMember, `items:${projectId}`)).toBe('0');
      } finally {
        setScopeKinds();
      }
      const res = await asOwner.sync.rev.get({ query: { scopes: `items:${projectId}` } });
      expect(res.status).toBe(400);
    });

    it("refuses an extension's kind the core has", () => {
      const kind = { key: (id: number) => `board:${id}`, resource: null };
      expect(() => setScopeKinds({ board: kind })).toThrow("Scope kind 'board' is taken");
      expect(() => setScopeKinds({ runnerQueue: kind })).toThrow();
    });

    it('rejects more scopes than the limit', async () => {
      const { asOwner, projectId } = await setup();
      const scopes = Array.from({ length: 21 }, () => `board:${projectId}`).join(',');
      const res = await asOwner.sync.rev.get({ query: { scopes } });
      expect(res.status).toBe(400);
    });
  });

  describe('board scope', () => {
    it('moves when an issue is created, edited, archived and deleted', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const board = `board:${projectId}`;

      const empty = await rev(asOwner, board);
      const issue = (await createIssue(asOwner, columnId)).data!;
      const created = await rev(asOwner, board);
      expect(created).not.toBe(empty);

      await asOwner.issues({ issueId: issue.id }).patch({ title: 'Renamed' });
      const edited = await rev(asOwner, board);
      expect(edited).not.toBe(created);

      await asOwner.issues({ issueId: issue.id }).archive.post();
      const archived = await rev(asOwner, board);
      expect(archived).not.toBe(edited);

      await asOwner.issues({ issueId: issue.id }).delete();
      expect(await rev(asOwner, board)).not.toBe(archived);
    });

    it('moves when a label is attached to an issue', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const label = (
        await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug', color: '#f00' })
      ).data!;
      const before = await rev(asOwner, `board:${projectId}`);

      await asOwner.issues({ issueId: issue.id }).patch({ labelIds: [label.id] });

      expect(await rev(asOwner, `board:${projectId}`)).not.toBe(before);
    });

    // The board carries the checklists, to check a move into a completed column.
    it('moves when a checklist or one of its items changes', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const board = `board:${projectId}`;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const before = await rev(asOwner, board);

      const checklist = (
        await asOwner.issues({ issueId: issue.id }).checklists.post({ title: 'Acceptance' })
      ).data!;
      const created = await rev(asOwner, board);
      expect(created).not.toBe(before);

      const item = (
        await asOwner.checklists({ checklistId: checklist.id }).items.post({ content: 'Docs' })
      ).data!;
      const added = await rev(asOwner, board);
      expect(added).not.toBe(created);

      await asOwner.checklists.items({ itemId: item.id }).patch({ done: true });
      expect(await rev(asOwner, board)).not.toBe(added);
    });

    it('moves when a relation between two issues is added and removed', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const a = (await createIssue(asOwner, columnId, { title: 'A' })).data!;
      const b = (await createIssue(asOwner, columnId, { title: 'B' })).data!;
      const before = await rev(asOwner, `board:${projectId}`);

      const link = (
        await asOwner.issues({ issueId: a.id }).links.post({ targetIssueId: b.id, kind: 'blocks' })
      ).data!;
      const linked = await rev(asOwner, `board:${projectId}`);
      expect(linked).not.toBe(before);

      await asOwner.issues({ issueId: a.id }).links({ linkId: link.id }).delete();
      expect(await rev(asOwner, `board:${projectId}`)).not.toBe(linked);
    });

    it('moves when an initiative holding its issues or a cycle changes', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const board = `board:${projectId}`;
      const initiative = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q3' })
      ).data!;
      const empty = await rev(asOwner, board);
      await asOwner.initiatives({ initiativeId: initiative.id }).patch({ title: 'Q3 plan' });
      expect(await rev(asOwner, board)).toBe(empty);

      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Task', initiativeId: initiative.id });
      const afterInitiative = await rev(asOwner, board);
      expect(afterInitiative).not.toBe(empty);

      await asOwner.initiatives({ initiativeId: initiative.id }).patch({ title: 'Q4' });
      const afterRename = await rev(asOwner, board);
      expect(afterRename).not.toBe(afterInitiative);

      await asOwner
        .projects({ projectKey: 'MKT' })
        .cycles.post({ name: 'Sprint 1', startDate: '2026-01-01', endDate: '2026-01-14' });
      expect(await rev(asOwner, board)).not.toBe(afterRename);
    });

    it('stays put when only an issue comment is added', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const before = await rev(asOwner, `board:${projectId}`);

      await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'note' });

      expect(await rev(asOwner, `board:${projectId}`)).toBe(before);
    });
  });

  // A worklog write moves the board through issue_worklog_rev. The issue and its
  // initiative move a second time whenever the service also records the change on
  // the feed, so only a note-only edit leaves them at one.
  describe('worklog revisions', () => {
    it('moves the board by one and the issue and initiative by two except on a note-only edit', async () => {
      const { asOwner, projectId, columnId } = await setup();
      await asOwner.projects({ projectKey: 'MKT' }).settings.estimates.patch({
        points: false,
        time: false,
        logging: true,
      });
      const initiative = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q3' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId, { initiativeId: initiative.id })).data!;

      const scopes = `board:${projectId},issue:${issue.id},initiative:${initiative.id}`;
      const markers = () => revs(asOwner, scopes);
      const moved = async (from: Record<string, string>) => {
        const to = await markers();
        return {
          board: BigInt(to[`board:${projectId}`]) - BigInt(from[`board:${projectId}`]),
          issue: BigInt(to[`issue:${issue.id}`]) - BigInt(from[`issue:${issue.id}`]),
          initiative:
            BigInt(to[`initiative:${initiative.id}`]) - BigInt(from[`initiative:${initiative.id}`]),
        };
      };

      let from = await markers();
      const created = await asOwner
        .issues({ issueId: issue.id })
        .worklogs.post({ minutes: 30, spentOn: '2026-12-03', note: 'Initial' });
      expect(created.status).toBe(201);
      expect(await moved(from)).toEqual({ board: 1n, issue: 2n, initiative: 2n });

      from = await markers();
      const updated = await asOwner
        .worklogs({ worklogId: created.data!.id })
        .patch({ minutes: 60 });
      expect(updated.status).toBe(200);
      expect(await moved(from)).toEqual({ board: 1n, issue: 2n, initiative: 2n });

      from = await markers();
      const noted = await asOwner
        .worklogs({ worklogId: created.data!.id })
        .patch({ note: 'Updated note' });
      expect(noted.status).toBe(200);
      expect(await moved(from)).toEqual({ board: 1n, issue: 1n, initiative: 1n });

      from = await markers();
      const deleted = await asOwner.worklogs({ worklogId: created.data!.id }).delete();
      expect(deleted.status).toBe(204);
      expect(await moved(from)).toEqual({ board: 1n, issue: 2n, initiative: 2n });
    });
  });

  describe('trash scope', () => {
    it('moves on issue delete, restore and purge, and stays put on active writes', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const scope = `trash:${projectId}`;

      const issue = (await createIssue(asOwner, columnId)).data!;
      await asOwner.issues({ issueId: issue.id }).patch({ title: 'Renamed' });
      expect(await rev(asOwner, scope)).toBe('0');

      expect((await asOwner.issues({ issueId: issue.id }).delete()).status).toBe(204);
      const deleted = await rev(asOwner, scope);
      expect(deleted).not.toBe('0');

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'issue' })({ id: String(issue.id) })
            .restore.post()
        ).status,
      ).toBe(200);
      const restored = await rev(asOwner, scope);
      expect(restored).not.toBe(deleted);

      expect((await asOwner.issues({ issueId: issue.id }).delete()).status).toBe(204);
      const deletedAgain = await rev(asOwner, scope);
      expect(deletedAgain).not.toBe(restored);

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'issue' })({ id: String(issue.id) })
            .delete()
        ).status,
      ).toBe(204);
      expect(await rev(asOwner, scope)).not.toBe(deletedAgain);
    });

    it('moves on comment delete, restore and purge, including purge under a deleted issue', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const scope = `trash:${projectId}`;
      const board = `board:${projectId}`;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const comment = (await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'hi' }))
        .data!;
      expect(await rev(asOwner, scope)).toBe('0');
      const boardBefore = await rev(asOwner, board);

      expect((await asOwner.comments({ commentId: comment.id }).delete()).status).toBe(204);
      const deleted = await rev(asOwner, scope);
      expect(deleted).not.toBe('0');
      expect(await rev(asOwner, board)).toBe(boardBefore);

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'comment' })({ id: String(comment.id) })
            .restore.post()
        ).status,
      ).toBe(200);
      const restored = await rev(asOwner, scope);
      expect(restored).not.toBe(deleted);

      expect((await asOwner.comments({ commentId: comment.id }).delete()).status).toBe(204);
      const deletedAgain = await rev(asOwner, scope);
      expect(deletedAgain).not.toBe(restored);

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'comment' })({ id: String(comment.id) })
            .delete()
        ).status,
      ).toBe(204);
      const purgedActive = await rev(asOwner, scope);
      expect(purgedActive).not.toBe(deletedAgain);

      // An independently deleted comment stays in trash after its issue is soft-deleted;
      // purging it still moves the trash marker without recreating issue:<id>.
      const second = (await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'orphan' }))
        .data!;
      expect((await asOwner.comments({ commentId: second.id }).delete()).status).toBe(204);
      expect((await asOwner.issues({ issueId: issue.id }).delete()).status).toBe(204);
      const beforeOrphanPurge = await rev(asOwner, scope);

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'comment' })({ id: String(second.id) })
            .delete()
        ).status,
      ).toBe(204);
      expect(await rev(asOwner, scope)).not.toBe(beforeOrphanPurge);
      expect(await rev(asOwner, `issue:${issue.id}`)).toBe('0');
    });

    it('moves on attachment delete, restore and purge, including purge under a deleted issue', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const scope = `trash:${projectId}`;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const upload = (name: string) =>
        asOwner
          .issues({ issueId: issue.id })
          .attachments.post({ file: new File(['data'], name, { type: 'text/plain' }) });

      const att = (await upload('a.txt')).data!;
      expect(await rev(asOwner, scope)).toBe('0');

      expect((await asOwner.attachments({ publicId: att.id }).delete()).status).toBe(204);
      const deleted = await rev(asOwner, scope);
      expect(deleted).not.toBe('0');

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'attachment' })({ id: att.id })
            .restore.post()
        ).status,
      ).toBe(200);
      const restored = await rev(asOwner, scope);
      expect(restored).not.toBe(deleted);

      expect((await asOwner.attachments({ publicId: att.id }).delete()).status).toBe(204);
      const deletedAgain = await rev(asOwner, scope);
      expect(deletedAgain).not.toBe(restored);

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'attachment' })({ id: att.id })
            .delete()
        ).status,
      ).toBe(204);
      const purgedActive = await rev(asOwner, scope);
      expect(purgedActive).not.toBe(deletedAgain);

      const second = (await upload('b.txt')).data!;
      expect((await asOwner.attachments({ publicId: second.id }).delete()).status).toBe(204);
      expect((await asOwner.issues({ issueId: issue.id }).delete()).status).toBe(204);
      const beforeOrphanPurge = await rev(asOwner, scope);

      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .trash({ kind: 'attachment' })({ id: second.id })
            .delete()
        ).status,
      ).toBe(204);
      expect(await rev(asOwner, scope)).not.toBe(beforeOrphanPurge);
      expect(await rev(asOwner, `issue:${issue.id}`)).toBe('0');
    });

    it('hides the trash scope from non-members and members without work_items read', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const scope = `trash:${projectId}`;
      const issue = (await createIssue(asOwner, columnId)).data!;
      expect((await asOwner.issues({ issueId: issue.id }).delete()).status).toBe(204);
      expect(await rev(asOwner, scope)).not.toBe('0');

      const outsider = authedApi((await signUpTestUser()).cookie);
      expect(await rev(outsider, scope)).toBe('0');

      const { userId, api: asMember } = await addMember(asOwner);
      expect(await rev(asMember, scope)).not.toBe('0');

      const role = (await createRole(asOwner, 'MKT', { name: 'Guest', permissions: {} })).data!;
      await asOwner
        .projects({ projectKey: 'MKT' })
        .members({ userId })
        .patch({ role: 'member', roleId: role.id });
      expect(await rev(asMember, scope)).toBe('0');
    });
  });

  describe('issue scope', () => {
    it('moves on an edit and on a comment', async () => {
      const { asOwner, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const scope = `issue:${issue.id}`;

      const created = await rev(asOwner, scope);
      await asOwner.issues({ issueId: issue.id }).patch({ title: 'Renamed' });
      const edited = await rev(asOwner, scope);
      expect(edited).not.toBe(created);

      await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'note' });
      expect(await rev(asOwner, scope)).not.toBe(edited);
    });

    it('moves when a custom field value is set', async () => {
      const { asOwner, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Impact', fieldType: 'text' })
      ).data!;
      const before = await rev(asOwner, `issue:${issue.id}`);

      await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'hi' });

      expect(await rev(asOwner, `issue:${issue.id}`)).not.toBe(before);
    });

    it('is dropped when the issue is deleted and returns when restored from trash', async () => {
      const { asOwner, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      expect(await rev(asOwner, `issue:${issue.id}`)).not.toBe('0');

      const res = await asOwner.issues({ issueId: issue.id }).delete();
      expect(res.status).toBe(204);

      expect(await rev(asOwner, `issue:${issue.id}`)).toBe('0');

      const restored = await asOwner
        .projects({ projectKey: 'MKT' })
        .trash({ kind: 'issue' })({ id: String(issue.id) })
        .restore.post();
      expect(restored.status).toBe(200);
      expect(await rev(asOwner, `issue:${issue.id}`)).not.toBe('0');
    });

    it('stays dropped when an issue with comments is soft-deleted', async () => {
      const { asOwner, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const comment = await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'hello' });
      expect(comment.status).toBe(201);
      expect(await rev(asOwner, `issue:${issue.id}`)).not.toBe('0');

      const res = await asOwner.issues({ issueId: issue.id }).delete();
      expect(res.status).toBe(204);
      expect(await rev(asOwner, `issue:${issue.id}`)).toBe('0');
    });
  });

  describe('initiative scope', () => {
    it('moves on its own edit and on activity of an issue it holds', async () => {
      const { asOwner, columnId } = await setup();
      const initiative = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q3' })
      ).data!;
      const scope = `initiative:${initiative.id}`;

      const created = await rev(asOwner, scope);
      await asOwner.initiatives({ initiativeId: initiative.id }).patch({ status: 'active' });
      const edited = await rev(asOwner, scope);
      expect(edited).not.toBe(created);

      const issue = (await createIssue(asOwner, columnId, { initiativeId: initiative.id })).data!;
      const linked = await rev(asOwner, scope);
      expect(linked).not.toBe(edited);

      await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'note' });
      expect(await rev(asOwner, scope)).not.toBe(linked);
    });

    it('moves for both initiatives when an issue is moved between them', async () => {
      const { asOwner, columnId } = await setup();
      const initiatives = asOwner.projects({ projectKey: 'MKT' }).initiatives;
      const from = (await initiatives.post({ title: 'Q3' })).data!;
      const to = (await initiatives.post({ title: 'Q4' })).data!;
      const issue = (await createIssue(asOwner, columnId, { initiativeId: from.id })).data!;
      const scopes = `initiative:${from.id},initiative:${to.id}`;
      const before = await revs(asOwner, scopes);

      await asOwner.issues({ issueId: issue.id }).patch({ initiativeId: to.id });

      const after = await revs(asOwner, scopes);
      expect(after[`initiative:${from.id}`]).not.toBe(before[`initiative:${from.id}`]);
      expect(after[`initiative:${to.id}`]).not.toBe(before[`initiative:${to.id}`]);
    });
  });

  describe('documents scope', () => {
    it('moves for document and asset changes', async () => {
      const { asOwner, projectId } = await setup();
      const scope = `documents:${projectId}`;
      const initial = await rev(asOwner, scope);
      const documents = asOwner.projects({ projectKey: 'MKT' }).documents;

      const page = (await documents.post({ title: 'Handbook' })).data!;
      const created = await rev(asOwner, scope);
      expect(created).not.toBe(initial);

      await asOwner
        .documents({ documentId: page.id })
        .patch({ version: page.version, content: 'Updated' });
      const edited = await rev(asOwner, scope);
      expect(edited).not.toBe(created);

      const asset = await asOwner.documents({ documentId: page.id }).assets.post({
        file: new File(['diagram'], 'diagram.png', { type: 'image/png' }),
      });
      const uploaded = await rev(asOwner, scope);
      expect(uploaded).not.toBe(edited);

      await asOwner
        .documents({ documentId: page.id })
        .assets({ publicId: asset.data!.id })
        .delete();
      expect(await rev(asOwner, scope)).not.toBe(uploaded);
    });

    it('moves for a comment and for a change to it', async () => {
      const { asOwner, projectId } = await setup();
      const scope = `documents:${projectId}`;
      const documents = asOwner.projects({ projectKey: 'MKT' }).documents;
      const page = (
        await documents.post({
          title: 'Handbook',
          content: 'Hello world',
          contentJson: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
          },
        })
      ).data!;
      const before = await rev(asOwner, scope);

      const thread = await asOwner.documents({ documentId: page.id }).comments.post({
        body: 'Check',
        quote: 'Hello',
        from: 1,
        to: 6,
        version: page.version,
      });
      expect(thread.status).toBe(201);
      const commented = await rev(asOwner, scope);
      expect(commented).not.toBe(before);

      await asOwner
        .documents({ documentId: page.id })
        .comments({ commentId: thread.data!.id })
        .patch({ resolved: true });
      expect(await rev(asOwner, scope)).not.toBe(commented);
    });
  });

  describe('inbox scope', () => {
    it("moves for the notified user only, and not for someone else's inbox", async () => {
      const { asOwner, projectId, columnId } = await setup();
      const { userId, api: asMember } = await addMember(asOwner);

      const scope = `inbox:${projectId}`;
      const ownerBefore = await rev(asOwner, scope);
      const memberBefore = await rev(asMember, scope);

      await createIssue(asOwner, columnId, { assigneeUserId: userId });

      // The same scope string, but each session reads its own inbox: only the
      // assignee was notified.
      expect(await rev(asMember, scope)).not.toBe(memberBefore);
      expect(await rev(asOwner, scope)).toBe(ownerBefore);
    });

    it('moves when a notification is read', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const { userId, api: asMember } = await addMember(asOwner);
      await createIssue(asOwner, columnId, { assigneeUserId: userId });

      const before = await rev(asMember, `inbox:${projectId}`);
      const inbox = await asMember.notifications.get({ query: {} });
      await asMember
        .notifications({ id: inbox.data!.items[0].id })
        .read.post({ read: true } as never);

      expect(await rev(asMember, `inbox:${projectId}`)).not.toBe(before);
    });
  });

  describe('inbox:all scope', () => {
    // A member of MKT who also joins OPS, a second project of the same team.
    async function twoProjects() {
      const base = await setup();
      const { userId, api: asMember } = await addMember(base.asOwner);
      await createProject(base.asOwner, { key: 'OPS', name: 'Operations' });
      const ops = base.asOwner.projects({ projectKey: 'OPS' });
      await ops.members.post({ userId, role: 'member' });
      const opsColumnId = (await ops.get()).data!.columns[0].id;
      const notifyInOps = () =>
        ops.issues.post({ columnId: opsColumnId, title: 'Task', assigneeUserId: userId });
      return { ...base, userId, asMember, ops, notifyInOps };
    }

    it('moves when an inbox in any of the projects moves', async () => {
      const { asOwner, columnId, userId, asMember, notifyInOps } = await twoProjects();

      const initial = await rev(asMember, 'inbox:all');
      await createIssue(asOwner, columnId, { assigneeUserId: userId });
      const afterMkt = await rev(asMember, 'inbox:all');
      expect(afterMkt).not.toBe(initial);

      await notifyInOps();
      expect(await rev(asMember, 'inbox:all')).not.toBe(afterMkt);
    });

    it('leaves out a project the user can no longer read', async () => {
      const { asOwner, columnId, userId, asMember, ops, notifyInOps } = await twoProjects();
      await createIssue(asOwner, columnId, { assigneeUserId: userId });
      const mktOnly = await rev(asMember, 'inbox:all');

      await notifyInOps();
      expect(await rev(asMember, 'inbox:all')).not.toBe(mktOnly);

      expect((await ops.members({ userId }).delete()).status).toBe(204);
      expect(await rev(asMember, 'inbox:all')).toBe(mktOnly);
    });

    it("never reads someone else's inbox", async () => {
      const { asOwner, columnId } = await setup();
      const { userId } = await addMember(asOwner);
      const before = await rev(asOwner, 'inbox:all');

      await createIssue(asOwner, columnId, { assigneeUserId: userId });

      expect(await rev(asOwner, 'inbox:all')).toBe(before);
    });
  });

  describe('access', () => {
    it('reads a non-member\'s project as "0"', async () => {
      const { asOwner, projectId, columnId } = await setup();
      await createIssue(asOwner, columnId);
      expect(await rev(asOwner, `board:${projectId}`)).not.toBe('0');

      const outsider = authedApi((await signUpTestUser()).cookie);
      expect(await rev(outsider, `board:${projectId}`)).toBe('0');
    });

    it('reads a scope the member\'s role may not see as "0"', async () => {
      const { asOwner, projectId, columnId } = await setup();
      await createIssue(asOwner, columnId);
      const { userId, api: asMember } = await addMember(asOwner);
      const board = `board:${projectId}`;
      expect(await rev(asMember, board)).not.toBe('0');

      // A role that grants nothing, work items included.
      const role = (await createRole(asOwner, 'MKT', { name: 'Guest', permissions: {} })).data!;
      await asOwner
        .projects({ projectKey: 'MKT' })
        .members({ userId })
        .patch({ role: 'member', roleId: role.id });

      expect(await rev(asMember, board)).toBe('0');
    });

    it('hides a documents scope from a member without documents read access', async () => {
      const { asOwner, projectId } = await setup();
      await asOwner.projects({ projectKey: 'MKT' }).documents.post({ title: 'Handbook' });
      const { userId, api: asMember } = await addMember(asOwner);
      const scope = `documents:${projectId}`;
      expect(await rev(asMember, scope)).not.toBe('0');

      const role = (
        await createRole(asOwner, 'MKT', {
          name: 'Work items only',
          permissions: { work_items: { read: true } },
        })
      ).data!;
      await asOwner
        .projects({ projectKey: 'MKT' })
        .members({ userId })
        .patch({ role: 'member', roleId: role.id });

      expect(await rev(asMember, scope)).toBe('0');
    });

    it('requires a session', async () => {
      const { projectId } = await setup();
      const res = await api.sync.rev.get({ query: { scopes: `board:${projectId}` } });
      expect(res.status).toBe(401);
    });
  });

  describe('project delete', () => {
    it('removes the markers of the deleted project', async () => {
      const { asOwner, projectId, columnId } = await setup();
      const issue = (await createIssue(asOwner, columnId)).data!;
      expect(await rev(asOwner, `board:${projectId}`)).not.toBe('0');

      const res = await asOwner.projects({ projectKey: 'MKT' }).delete();
      expect(res.status).toBe(204);

      // A fresh project with the same key gets fresh markers: the caller is a member
      // again, so a leftover row would show up here.
      await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
      const view = await asOwner.projects({ projectKey: 'MKT' }).get();
      expect(await rev(asOwner, `board:${view.data!.project.id}`)).toBe('0');
      expect(await rev(asOwner, `issue:${issue.id}`)).toBe('0');
    });
  });
});
