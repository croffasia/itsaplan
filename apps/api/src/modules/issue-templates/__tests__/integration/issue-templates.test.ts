import { describe, it, expect, beforeEach } from 'bun:test';
import { db } from '@repo/db';
import { sql } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { addProjectMember } from '#tests/helpers/members';
import { resetDb } from '#tests/helpers/db';
import { blockedBy, send } from '#tests/helpers/locks';

// Issue templates are the presets a new issue can be created from. They belong to
// a project, and every property they preset is optional. Routes live under
// /projects/:projectKey/issue-templates, so the permission guard runs on
// :projectKey and the service scopes every template to that project. The project
// scaffold (GET /projects/:projectKey) carries the list the create dialog reads.

// Treaty maps the hyphenated segment as a bracketed accessor.
function templates(client: Api, projectKey = 'MKT') {
  return client.projects({ projectKey })['issue-templates'];
}

// A project plus the ids of the pieces a template can preset.
async function setupProject() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const scaffold = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
  const label = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug' })).data!;
  const type = (await asOwner.projects({ projectKey: 'MKT' })['issue-types'].post({ name: 'Bug' }))
    .data!;
  return {
    asOwner,
    ownerUserId: owner.userId,
    columnId: scaffold.columns[0].id,
    labelId: label.id,
    typeId: type.id,
  };
}

async function listTemplates(client: Api, projectKey = 'MKT') {
  return (await templates(client, projectKey).get()).data!;
}

describe('issue-templates', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('deactivated preset assignees', () => {
    it('refuses a deactivated account as the preset assignee', async () => {
      const { asOwner, ownerUserId } = await setupProject();
      await addProjectMember(asOwner, 'MKT');
      const project = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
      const leaver = project.assignees.find((a) => a.userId !== ownerUserId)!.userId;
      expect((await asOwner.god.users({ userId: leaver }).deactivate.post()).status).toBe(200);

      const res = await templates(asOwner).post({ name: 'Bug', assigneeUserId: leaver });

      expect(res.status).toBe(400);
    });

    it('takes a save that keeps the preset assignee, and one that replaces it', async () => {
      const { asOwner, ownerUserId } = await setupProject();
      await addProjectMember(asOwner, 'MKT');
      const project = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
      const leaver = project.assignees.find((a) => a.userId !== ownerUserId)!.userId;
      const template = (await templates(asOwner).post({ name: 'Bug', assigneeUserId: leaver }))
        .data!;
      expect((await asOwner.god.users({ userId: leaver }).deactivate.post()).status).toBe(200);

      const kept = await templates(asOwner)({ templateId: template.id }).patch({
        name: 'Defect',
        assigneeUserId: leaver,
      });
      expect(kept.status).toBe(200);
      expect(kept.data).toMatchObject({ name: 'Defect', assigneeUserId: leaver });

      const replaced = await templates(asOwner)({ templateId: template.id }).patch({
        assigneeUserId: ownerUserId,
      });
      expect(replaced.status).toBe(200);
      expect(replaced.data).toMatchObject({ assigneeUserId: ownerUserId });
    });
  });

  describe('create', () => {
    it('creates a template with only a name and presets nothing', async () => {
      const { asOwner } = await setupProject();

      const created = await templates(asOwner).post({ name: 'Bug report' });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        name: 'Bug report',
        description: '',
        titleTemplate: '',
        descriptionTemplate: '',
        typeId: null,
        columnId: null,
        priority: null,
        assigneeUserId: null,
        labelIds: [],
      });

      expect((await listTemplates(asOwner)).map((t) => t.name)).toEqual(['Bug report']);
    });

    it('stores every preset it is given', async () => {
      const { asOwner, ownerUserId, columnId, labelId, typeId } = await setupProject();

      const created = await templates(asOwner).post({
        name: 'Scraper fix',
        description: 'For a broken scraper',
        titleTemplate: 'Fix scraper',
        descriptionTemplate: '## Steps\n1.',
        typeId,
        columnId,
        priority: 'high',
        assigneeUserId: ownerUserId,
        labelIds: [labelId],
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        name: 'Scraper fix',
        description: 'For a broken scraper',
        titleTemplate: 'Fix scraper',
        descriptionTemplate: '## Steps\n1.',
        typeId,
        columnId,
        priority: 'high',
        assigneeUserId: ownerUserId,
        labelIds: [labelId],
      });
    });

    it('rejects an empty name', async () => {
      const { asOwner } = await setupProject();
      expect((await templates(asOwner).post({ name: '' })).status).toBe(400);
    });

    it('rejects an unknown priority', async () => {
      const { asOwner } = await setupProject();
      const res = await templates(asOwner).post({ name: 'Bug', priority: 'Urgent' as never });
      expect(res.status).toBe(400);
    });

    it('rejects a name the project already uses', async () => {
      const { asOwner } = await setupProject();
      await templates(asOwner).post({ name: 'Bug report' });

      const res = await templates(asOwner).post({ name: 'Bug report' });

      expect(res.status).toBe(409);
      expect(res.error?.value).toMatchObject({
        error: 'An issue template with this name already exists.',
      });
    });

    it('rejects a preset that belongs to another project', async () => {
      const { asOwner } = await setupProject();
      await createProject(asOwner, { key: 'OPS', name: 'Ops' });
      const other = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!;

      const created = await templates(asOwner).post({
        name: 'Cross project',
        columnId: other.columns[0].id,
      });
      expect(created.status).toBe(400);
    });

    it('rejects an assignee who is not a project member', async () => {
      const { asOwner } = await setupProject();
      const outsider = await signUpTestUser();

      const created = await templates(asOwner).post({
        name: 'Outsider',
        assigneeUserId: outsider.userId,
      });
      expect(created.status).toBe(400);
    });
  });

  describe('read', () => {
    it('lists the project templates on the project scaffold', async () => {
      const { asOwner, labelId } = await setupProject();
      await templates(asOwner).post({ name: 'Bug report', labelIds: [labelId] });

      const scaffold = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
      expect(scaffold.issueTemplates).toMatchObject([{ name: 'Bug report', labelIds: [labelId] }]);
    });

    it('does not list a template of another project', async () => {
      const { asOwner } = await setupProject();
      await createProject(asOwner, { key: 'OPS', name: 'Ops' });
      await templates(asOwner).post({ name: 'Bug report' });

      expect(await listTemplates(asOwner, 'OPS')).toEqual([]);
    });
  });

  describe('update', () => {
    it('keeps the properties the patch leaves out', async () => {
      const { asOwner, typeId } = await setupProject();
      const created = (await templates(asOwner).post({ name: 'Bug report', typeId })).data!;

      const updated = await templates(asOwner)({ templateId: created.id }).patch({
        name: 'Bug',
      });
      expect(updated.status).toBe(200);
      expect(updated.data).toMatchObject({ name: 'Bug', typeId });
    });

    it('clears a preset set to null', async () => {
      const { asOwner, typeId } = await setupProject();
      const created = (await templates(asOwner).post({ name: 'Bug report', typeId })).data!;

      const updated = await templates(asOwner)({ templateId: created.id }).patch({ typeId: null });
      expect(updated.data).toMatchObject({ typeId: null });
    });

    it('replaces the whole label set', async () => {
      const { asOwner, labelId } = await setupProject();
      const other = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'chore' }))
        .data!;
      const created = (await templates(asOwner).post({ name: 'Bug report', labelIds: [labelId] }))
        .data!;

      const updated = await templates(asOwner)({ templateId: created.id }).patch({
        labelIds: [other.id],
      });
      expect(updated.data).toMatchObject({ labelIds: [other.id] });
    });

    it('runs two label edits one after the other', async () => {
      const { asOwner, labelId } = await setupProject();
      const other = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'chore' }))
        .data!;
      const created = (await templates(asOwner).post({ name: 'Bug report' })).data!;
      const edit = templates(asOwner)({ templateId: created.id });

      const requests = await db.transaction(async (tx) => {
        // Hold the first edit at the insert of the label this transaction locks.
        await tx.execute(sql`SELECT id FROM label WHERE id = ${labelId} FOR UPDATE`);
        const first = edit.patch({ labelIds: [labelId] });
        const pid = await blockedBy(tx, null);
        if (pid === null) throw new Error('Expected the first edit to be held');
        const second = send(() => edit.patch({ labelIds: [other.id] }));
        await blockedBy(tx, pid, () => second.done);
        return { first, second: second.response };
      });
      const [first, second] = await Promise.all([requests.first, requests.second]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      const [template] = await listTemplates(asOwner);
      expect(template).toMatchObject({ labelIds: [other.id] });
    });

    it('answers 404 for a template of another project', async () => {
      const { asOwner } = await setupProject();
      await createProject(asOwner, { key: 'OPS', name: 'Ops' });
      const created = (await templates(asOwner).post({ name: 'Bug report' })).data!;

      const updated = await templates(
        asOwner,
        'OPS',
      )({ templateId: created.id }).patch({
        name: 'Moved',
      });
      expect(updated.status).toBe(404);
    });

    it('rejects a rename onto a name the project already uses', async () => {
      const { asOwner } = await setupProject();
      await templates(asOwner).post({ name: 'Bug report' });
      const other = (await templates(asOwner).post({ name: 'Feature request' })).data!;

      const res = await templates(asOwner)({ templateId: other.id }).patch({ name: 'Bug report' });

      expect(res.status).toBe(409);
      expect(res.error?.value).toMatchObject({
        error: 'An issue template with this name already exists.',
      });
    });
  });

  describe('delete', () => {
    it('deletes a template', async () => {
      const { asOwner } = await setupProject();
      const created = (await templates(asOwner).post({ name: 'Bug report' })).data!;

      expect((await templates(asOwner)({ templateId: created.id }).delete()).status).toBe(204);
      expect(await listTemplates(asOwner)).toEqual([]);
    });

    it('answers 404 for a template that does not exist', async () => {
      const { asOwner } = await setupProject();
      expect((await templates(asOwner)({ templateId: 987654 }).delete()).status).toBe(404);
    });

    it('keeps the template when a label it presets is deleted', async () => {
      const { asOwner, labelId } = await setupProject();
      const created = (await templates(asOwner).post({ name: 'Bug report', labelIds: [labelId] }))
        .data!;

      await asOwner.projects({ projectKey: 'MKT' }).labels({ labelId }).delete();

      const list = await listTemplates(asOwner);
      expect(list).toMatchObject([{ id: created.id, labelIds: [] }]);
    });
  });

  describe('access', () => {
    it('denies a non-member on every issue-templates route', async () => {
      const { asOwner } = await setupProject();
      const created = (await templates(asOwner).post({ name: 'Bug report' })).data!;
      const outsider = authedApi((await signUpTestUser()).cookie);

      // Guard-thrown 403 is not in Treaty's inferred error-status union, so assert
      // on the top-level status.
      expect((await templates(outsider).get()).status).toBe(403);
      expect((await templates(outsider).post({ name: 'X' })).status).toBe(403);
      expect(
        (await templates(outsider)({ templateId: created.id }).patch({ name: 'X' })).status,
      ).toBe(403);
      expect((await templates(outsider)({ templateId: created.id }).delete()).status).toBe(403);
    });
  });
});
