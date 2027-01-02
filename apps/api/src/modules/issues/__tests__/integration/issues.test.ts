import { describe, it, expect, beforeEach } from 'bun:test';
import { db, issue } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { apiKeyApi, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { blockedBy, send } from '#tests/helpers/locks';

// Issues live under a project. Create is /projects/:projectKey/issues (permission
// guard on :projectKey); the other routes address the issue by its own id
// (/issues/:issueId) and resolve access through the workItem guard. An issue is
// read back through GET /issues/:issueId (with its custom field values) or through
// the project view (GET /projects/:projectKey → `issues`, which carries labelIds
// and set field values). createProject seeds five default columns.

interface Setup {
  asOwner: Api;
  ownerUserId: string;
  columnId: number;
  columnIds: number[];
}

// A fresh project plus the ids of its seeded columns. columnIds[0] is used as the
// default target column for created issues.
async function setupProject(): Promise<Setup> {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columnIds = view.data!.columns.map((c) => c.id);
  return { asOwner, ownerUserId: owner.userId, columnId: columnIds[0], columnIds };
}

function createIssue(client: Api, columnId: number, patch: Record<string, unknown> = {}) {
  return client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task', ...patch });
}

// A label of a second project, which no issue of the first one may carry.
async function foreignLabel(client: Api) {
  await createProject(client, { key: 'OPS', name: 'Operations' });
  const res = await client.projects({ projectKey: 'OPS' }).labels.post({ name: 'ops-secret' });
  return res.data!;
}

// A column and an issue type of a second project, which no issue of the first one
// may point at.
async function foreignProject(client: Api) {
  await createProject(client, { key: 'OPS', name: 'Operations' });
  const view = await client.projects({ projectKey: 'OPS' }).get();
  const type = await client
    .projects({ projectKey: 'OPS' })
    ['issue-types'].post({ name: 'Incident' });
  return { columnId: view.data!.columns[0].id, typeId: type.data!.id };
}

// The board's issue list (carries labelIds and set custom field values).
async function issuesOf(client: Api, projectKey = 'MKT') {
  const board = await client.projects({ projectKey }).issues.board.get();
  return board.data!.issues;
}

describe('issues', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('create', () => {
    it('creates an issue and returns it with an identifier and position', async () => {
      const { asOwner, columnId } = await setupProject();

      const created = await createIssue(asOwner, columnId, { title: 'Ship the docs' });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        title: 'Ship the docs',
        columnId,
        description: '',
        labelIds: [],
      });
      expect(created.data?.identifier).toMatch(/^MKT-\d+$/);
      expect(typeof created.data?.id).toBe('number');
      expect(typeof created.data?.position).toBe('number');

      const list = await issuesOf(asOwner);
      expect(list.map((i) => i.id)).toContain(created.data!.id);
    });

    it.each(['member', 'agent'] as const)(
      'records the %s who created the issue as its creator',
      async (author) => {
        const { asOwner, ownerUserId, columnId } = await setupProject();
        const bot = await createAgent(asOwner, 'MKT', {
          name: 'Bot',
          username: 'bot',
          kind: 'external',
        });
        const { client, userId } =
          author === 'agent'
            ? { client: apiKeyApi(bot.data!.apiKey!), userId: bot.data!.agent.userId }
            : { client: asOwner, userId: ownerUserId };

        const created = await createIssue(client, columnId);
        expect(created.status).toBe(201);
        expect(created.data?.createdByUserId).toBe(userId);
      },
    );

    it('returns the linked initiative expanded to id, title and status', async () => {
      const { asOwner, columnId } = await setupProject();
      const initiative = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .initiatives.post({ title: 'Q3 Launch', status: 'active' })
      ).data!;

      const created = await createIssue(asOwner, columnId, { initiativeId: initiative.id });
      expect(created.status).toBe(201);
      expect(created.data?.initiative).toEqual({
        id: initiative.id,
        title: 'Q3 Launch',
        status: 'active',
      });

      // The board payload carries the same expanded shape.
      const onBoard = (await issuesOf(asOwner)).find((i) => i.id === created.data!.id);
      expect(onBoard?.initiative).toEqual({
        id: initiative.id,
        title: 'Q3 Launch',
        status: 'active',
      });
    });

    it('stores the optional fields when provided', async () => {
      const { asOwner, columnId } = await setupProject();
      const created = await createIssue(asOwner, columnId, {
        title: 'With details',
        description: 'the body',
        priority: 'high',
        startDate: '2026-01-01',
        dueDate: '2026-02-01',
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({ description: 'the body', priority: 'high' });
      // `date` columns come back as 'YYYY-MM-DD', which Eden Treaty revives into a Date.
      expect(new Date(created.data!.startDate!).getTime()).toBe(new Date('2026-01-01').getTime());
      expect(new Date(created.data!.dueDate!).getTime()).toBe(new Date('2026-02-01').getTime());
    });

    it('accepts a description of 50000 characters and rejects a longer one', async () => {
      const { asOwner, columnId } = await setupProject();
      const fits = await createIssue(asOwner, columnId, { description: 'x'.repeat(50_000) });
      expect(fits.status).toBe(201);
      const over = await createIssue(asOwner, columnId, { description: 'x'.repeat(50_001) });
      expect(over.status).toBe(400);
    });

    it('accepts each valid priority and rejects non-enum strings', async () => {
      const { asOwner, columnId } = await setupProject();
      for (const p of ['urgent', 'high', 'medium', 'low'] as const) {
        const res = await createIssue(asOwner, columnId, { priority: p });
        expect(res.status).toBe(201);
        expect(res.data).toMatchObject({ priority: p });
      }
      for (const bad of ['Urgent', 'URGENT', 'critical', 'none', '']) {
        const res = await createIssue(asOwner, columnId, { priority: bad as never });
        expect(res.status).toBe(400);
        expect(res.error!.value).toEqual({
          error: `Property 'priority' should be one of: "urgent", "high", "medium", "low", null`,
        } as never);
      }
    });

    it('hands out an increasing per-project sequence number', async () => {
      const { asOwner, columnId } = await setupProject();
      const first = (await createIssue(asOwner, columnId)).data!;
      const second = (await createIssue(asOwner, columnId)).data!;

      const seq = (id: string) => Number(id.split('-')[1]);
      expect(seq(second.identifier)).toBe(seq(first.identifier) + 1);
    });

    it('gives a later issue in the same column a higher position', async () => {
      const { asOwner, columnId } = await setupProject();
      const first = (await createIssue(asOwner, columnId)).data!;
      const second = (await createIssue(asOwner, columnId)).data!;
      expect(second.position).toBeGreaterThan(first.position);
    });

    it('attaches labels passed as labelIds', async () => {
      const { asOwner, columnId } = await setupProject();
      const label = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug' }))
        .data!;

      const created = await createIssue(asOwner, columnId, { labelIds: [label.id] });
      expect(created.status).toBe(201);
      expect(created.data?.labelIds).toEqual([label.id]);

      // The project view also reports the label on the issue.
      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === created.data!.id)?.labelIds).toEqual([label.id]);
    });

    it('rejects a label of another project and creates no issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignLabel(asOwner);

      const created = await createIssue(asOwner, columnId, { labelIds: [foreign.id] });
      expect(created.status).toBe(400);
      expect(await issuesOf(asOwner)).toHaveLength(0);
    });

    it('rejects a column of another project and creates no issue', async () => {
      const { asOwner } = await setupProject();
      const foreign = await foreignProject(asOwner);

      const created = await createIssue(asOwner, foreign.columnId);
      expect(created.status).toBe(400);
      expect(await issuesOf(asOwner)).toHaveLength(0);
    });

    it('rejects an issue type of another project and creates no issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignProject(asOwner);

      const created = await createIssue(asOwner, columnId, { typeId: foreign.typeId });
      expect(created.status).toBe(400);
      expect(await issuesOf(asOwner)).toHaveLength(0);
    });

    it('rejects an empty title', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await createIssue(asOwner, columnId, { title: '' });
      expect(res.status).toBe(400);
    });

    it('accepts a title of 500 characters and rejects a longer one', async () => {
      const { asOwner, columnId } = await setupProject();
      expect((await createIssue(asOwner, columnId, { title: 'x'.repeat(500) })).status).toBe(201);
      expect((await createIssue(asOwner, columnId, { title: 'x'.repeat(501) })).status).toBe(400);
      expect(await issuesOf(asOwner)).toHaveLength(1);
    });

    it('rejects a missing columnId', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ title: 'No column' } as unknown as { columnId: number; title: string });
      expect(res.status).toBe(400);
    });

    it('returns 404 for an unknown project', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'NOPE' })
        .issues.post({ columnId, title: 'X' });
      expect(res.status).toBe(404);
    });
  });

  describe('get', () => {
    it('returns the issue with its custom field values', async () => {
      const { asOwner, columnId } = await setupProject();
      await asOwner
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name: 'Severity', fieldType: 'text' });
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner.issues({ issueId: issue.id }).get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ id: issue.id, title: 'Task' });
      // The project-wide field is listed (unset → value null).
      expect(res.data?.fields.map((f) => f.name)).toContain('Severity');
      expect(res.data?.fields.find((f) => f.name === 'Severity')?.value).toBeNull();
    });

    it('returns 404 for a missing issue', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.issues({ issueId: 999999 }).get();
      expect(res.status).toBe(404);
    });

    it('rejects a non-numeric issue id', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.issues({ issueId: 'abc' as unknown as number }).get();
      expect(res.status).toBe(400);
    });
  });

  // GET /projects/:projectKey/issues/:sequenceNumber resolves an issue by its
  // human number (the identifier-based URL), including archived ones.
  describe('get by number', () => {
    it('returns the issue matching the project-scoped number', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues({ sequenceNumber: issue.sequenceNumber })
        .get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ id: issue.id, identifier: issue.identifier });
    });

    it('resolves an archived issue too', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      await asOwner.issues({ issueId: issue.id }).archive.post();

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues({ sequenceNumber: issue.sequenceNumber })
        .get();
      expect(res.status).toBe(200);
      expect(res.data?.archivedAt).toBeTruthy();
    });

    it('returns 404 for an unknown number', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues({ sequenceNumber: 999999 })
        .get();
      expect(res.status).toBe(404);
    });
  });

  describe('dates', () => {
    // The value goes into a `date` column, so an unvalidated one reaches Postgres
    // and answers 500 with the driver's message instead of 400.
    it('rejects a due date that is not YYYY-MM-DD', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
        columnId,
        title: 'Dated',
        dueDate: '01.02.2026',
      });
      expect(res.status).toBe(400);
    });

    it('rejects a due date an update sends in another notation', async () => {
      const { asOwner, columnId } = await setupProject();
      const created = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Dated' });
      const res = await asOwner
        .issues({ issueId: created.data!.id })
        .patch({ dueDate: '01.02.2026' });
      expect(res.status).toBe(400);
    });

    it('rejects a date whose month does not exist', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Dated', dueDate: '2026-13-45' });
      expect(res.status).toBe(400);
    });

    it('rejects an impossible dueDate such as February 30', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Dated', dueDate: '2027-02-30' });
      expect(res.status).toBe(400);
    });

    it('rejects an impossible startDate such as November 31', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Dated', startDate: '2026-11-31' });
      expect(res.status).toBe(400);
    });

    it('rejects an impossible dueDate on update', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const res = await asOwner.issues({ issueId: issue.id }).patch({ dueDate: '2027-02-30' });
      expect(res.status).toBe(400);
    });

    it('takes February 29 only in a leap year, and no year 0', async () => {
      const { asOwner, columnId } = await setupProject();
      const statusOf = async (dueDate: string) =>
        (await createIssue(asOwner, columnId, { dueDate })).status;
      for (const day of ['2024-02-29', '2000-02-29']) expect(await statusOf(day)).toBe(201);
      for (const day of ['2027-02-29', '1900-02-29', '0000-01-01'])
        expect(await statusOf(day)).toBe(400);
    });

    it('rejects an impossible day in the due filters of both lists', async () => {
      const { asOwner } = await setupProject();
      const inProject = asOwner.projects({ projectKey: 'MKT' }).issues;
      for (const query of [{ dueFrom: '2026-11-31' }, { dueTo: '2027-02-30' }]) {
        const error = `${Object.keys(query)[0]} is not a valid YYYY-MM-DD date`;
        for (const res of [await inProject.get({ query }), await asOwner.issues.get({ query })]) {
          expect(res.status).toBe(400);
          expect(res.error!.value).toEqual({ error } as never);
        }
      }
    });

    it('rejects a due date before the start date on create', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await createIssue(asOwner, columnId, {
        startDate: '2026-09-08',
        dueDate: '2026-08-30',
      });
      expect(res.status).toBe(400);
    });

    it('allows a due date equal to the start date', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await createIssue(asOwner, columnId, {
        startDate: '2026-09-08',
        dueDate: '2026-09-08',
      });
      expect(res.status).toBe(201);
    });

    it('rejects a due date patched before the stored start date', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId, { startDate: '2026-09-08' })).data!;
      const res = await asOwner.issues({ issueId: issue.id }).patch({ dueDate: '2026-08-30' });
      expect(res.status).toBe(400);
    });

    it('rejects a start date patched after the stored due date', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId, { dueDate: '2026-08-30' })).data!;
      const res = await asOwner.issues({ issueId: issue.id }).patch({ startDate: '2026-09-08' });
      expect(res.status).toBe(400);
    });
  });

  describe('update', () => {
    it('updates the title', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ title: 'Renamed' });
      expect(patched.status).toBe(200);
      expect(patched.data).toMatchObject({ title: 'Renamed' });

      const read = await asOwner.issues({ issueId: issue.id }).get();
      expect(read.data?.title).toBe('Renamed');
    });

    it('bounds the description the way a new issue is bounded', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const edit = asOwner.issues({ issueId: issue.id });
      expect((await edit.patch({ description: 'x'.repeat(50_000) })).status).toBe(200);
      expect((await edit.patch({ description: 'x'.repeat(50_001) })).status).toBe(400);
    });

    it('only inserts uploaded files if the description is still the one created', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const edit = asOwner.issues({ issueId: issue.id });
      const upload = { description: '![a](/media/a)', onlyIfDescription: '' };
      const inserted = await edit.patch(upload);
      expect(inserted.status).toBe(200);
      expect(inserted.data!.description).toBe(upload.description);

      await edit.patch({ description: 'Edited while uploading' });
      const late = await edit.patch(upload);
      expect(late.status).toBe(200);
      expect(late.data!.description).toBe('Edited while uploading');
      expect((await edit.get()).data!.description).toBe('Edited while uploading');
      expect((await edit.patch({ ...upload, labelIds: [] })).status).toBe(400);
      expect((await edit.patch({ ...upload, title: 'Mixed' })).status).toBe(400);
    });

    it('moves the issue to another column', async () => {
      const { asOwner, columnId, columnIds } = await setupProject();
      const target = columnIds[1];
      const issue = (await createIssue(asOwner, columnId)).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ columnId: target });
      expect(patched.status).toBe(200);
      expect(patched.data?.columnId).toBe(target);
    });

    it('reorders the issue within a column', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ position: 5 });
      expect(patched.status).toBe(200);
      expect(patched.data?.position).toBe(5);
    });

    it('replaces the label set', async () => {
      const { asOwner, columnId } = await setupProject();
      const a = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'a' })).data!;
      const b = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'b' })).data!;
      const issue = (await createIssue(asOwner, columnId, { labelIds: [a.id] })).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ labelIds: [b.id] });
      expect(patched.status).toBe(200);
      expect(patched.data?.labelIds).toEqual([b.id]);

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === issue.id)?.labelIds).toEqual([b.id]);
    });

    it('rejects a label of another project and keeps the current set', async () => {
      const { asOwner, columnId } = await setupProject();
      const own = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'a' })).data!;
      const foreign = await foreignLabel(asOwner);
      const issue = (await createIssue(asOwner, columnId, { labelIds: [own.id] })).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ labelIds: [foreign.id] });
      expect(patched.status).toBe(400);

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === issue.id)?.labelIds).toEqual([own.id]);
    });

    it('rejects a label of another project and stores none of the other changes', async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignLabel(asOwner);
      const issue = (await createIssue(asOwner, columnId, { title: 'Original' })).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({
        title: 'Changed',
        labelIds: [foreign.id],
      });
      expect(patched.status).toBe(400);
      expect(patched.error?.value).toMatchObject({ error: 'Labels must belong to this project' });

      const read = await asOwner.issues({ issueId: issue.id }).get();
      expect(read.data).toMatchObject({ title: 'Original', labelIds: [] });
    });

    it('rejects a column of another project and keeps the current one', async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignProject(asOwner);
      const issue = (await createIssue(asOwner, columnId)).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({
        columnId: foreign.columnId,
      });
      expect(patched.status).toBe(400);

      const read = await asOwner.issues({ issueId: issue.id }).get();
      expect(read.data?.columnId).toBe(columnId);
    });

    it('rejects an issue type of another project and keeps the current one', async () => {
      const { asOwner, columnId } = await setupProject();
      const own = (
        await asOwner.projects({ projectKey: 'MKT' })['issue-types'].post({ name: 'Bug' })
      ).data!;
      const foreign = await foreignProject(asOwner);
      const issue = (await createIssue(asOwner, columnId, { typeId: own.id })).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ typeId: foreign.typeId });
      expect(patched.status).toBe(400);

      const read = await asOwner.issues({ issueId: issue.id }).get();
      expect(read.data?.typeId).toBe(own.id);
    });

    it('changes only the given fields', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId, { title: 'Keep', priority: 'low' }))
        .data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ priority: 'high' });
      expect(patched.data).toMatchObject({ title: 'Keep', priority: 'high' });
    });

    it('returns 404 for a missing issue', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.issues({ issueId: 999999 }).patch({ title: 'Nope' });
      expect(res.status).toBe(404);
    });

    it('rejects an empty title', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const res = await asOwner.issues({ issueId: issue.id }).patch({ title: '' });
      expect(res.status).toBe(400);
    });

    it('renames to a title of 500 characters and rejects a longer one', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const rename = (title: string) => asOwner.issues({ issueId: issue.id }).patch({ title });

      expect((await rename('x'.repeat(500))).status).toBe(200);
      expect((await rename('y'.repeat(501))).status).toBe(400);
      const res = await asOwner.issues({ issueId: issue.id }).get();
      expect(res.data?.title).toBe('x'.repeat(500));
    });

    it('rejects an invalid priority and accepts the four canonical values', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      for (const bad of ['Urgent', 'URGENT', 'critical']) {
        const res = await asOwner.issues({ issueId: issue.id }).patch({ priority: bad as never });
        expect(res.status).toBe(400);
      }
      const ok = await asOwner.issues({ issueId: issue.id }).patch({ priority: 'medium' });
      expect(ok.status).toBe(200);
      expect(ok.data).toMatchObject({ priority: 'medium' });
    });

    it('rejects a non-numeric issue id', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .issues({ issueId: 'abc' as unknown as number })
        .patch({ title: 'X' });
      expect(res.status).toBe(400);
    });
  });

  describe('estimates', () => {
    it('stores both estimates on create and reads them back', async () => {
      const { asOwner, columnId } = await setupProject();
      const created = await createIssue(asOwner, columnId, {
        title: 'Sized',
        estimatePoints: 3,
        estimateMinutes: 90,
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({ estimatePoints: 3, estimateMinutes: 90 });

      const read = await asOwner.issues({ issueId: created.data!.id }).get();
      expect(read.data).toMatchObject({ estimatePoints: 3, estimateMinutes: 90 });
    });

    it('leaves both estimates unset on an issue created without them', async () => {
      const { asOwner, columnId } = await setupProject();
      const created = await createIssue(asOwner, columnId);
      expect(created.data).toMatchObject({ estimatePoints: null, estimateMinutes: null });
    });

    it('clears an estimate set back to null', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId, { estimateMinutes: 90 })).data!;

      const patched = await asOwner.issues({ issueId: issue.id }).patch({ estimateMinutes: null });
      expect(patched.status).toBe(200);
      expect(patched.data).toMatchObject({ estimateMinutes: null });
    });

    it('keeps a fractional points estimate', async () => {
      const { asOwner, columnId } = await setupProject();
      const created = await createIssue(asOwner, columnId, { estimatePoints: 0.5 });
      expect(created.data).toMatchObject({ estimatePoints: 0.5 });
    });

    it('rejects a negative estimate', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      expect((await createIssue(asOwner, columnId, { estimatePoints: -1 })).status).toBe(400);
      expect(
        (await asOwner.issues({ issueId: issue.id }).patch({ estimateMinutes: -30 })).status,
      ).toBe(400);
    });

    it('takes estimates up to 100 points and 1,000 hours', async () => {
      const { asOwner, columnId } = await setupProject();
      const points = 100;
      const minutes = 1000 * 60;
      const create = (estimate: { estimatePoints?: number; estimateMinutes?: number }) =>
        createIssue(asOwner, columnId, estimate).then((res) => res.status);

      expect(await create({ estimatePoints: points, estimateMinutes: minutes })).toBe(201);
      expect(await create({ estimatePoints: points + 1 })).toBe(400);
      expect(await create({ estimateMinutes: minutes + 1 })).toBe(400);
    });

    it('rejects a time estimate that is not a whole number of minutes', async () => {
      const { asOwner, columnId } = await setupProject();
      const res = await createIssue(asOwner, columnId, { estimateMinutes: 1.5 });
      expect(res.status).toBe(400);
    });

    it('sets an estimate on many issues at once', async () => {
      const { asOwner, columnId } = await setupProject();
      const first = (await createIssue(asOwner, columnId)).data!;
      const second = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.patch({ ids: [first.id, second.id], patch: { estimatePoints: 2 } });
      expect(res.status).toBe(200);
      expect((await asOwner.issues({ issueId: second.id }).get()).data).toMatchObject({
        estimatePoints: 2,
      });
    });
  });

  describe('delete', () => {
    it('deletes the issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const del = await asOwner.issues({ issueId: issue.id }).delete();
      expect(del.status).toBe(204);

      const gone = await asOwner.issues({ issueId: issue.id }).get();
      expect(gone.status).toBe(404);
      const list = await issuesOf(asOwner);
      expect(list.map((i) => i.id)).not.toContain(issue.id);
    });

    it('returns 404 for a missing issue', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.issues({ issueId: 999999 }).delete();
      expect(res.status).toBe(404);
    });
  });

  // POST /issues/:issueId/archive hides the issue from the board (kept, restorable);
  // POST /issues/:issueId/restore brings it back. Archived issues are excluded from
  // the project view's `issues` and listed by GET /projects/:projectKey/issues/archived.
  describe('archive', () => {
    async function archivedOf(client: Api, projectKey = 'MKT') {
      const res = await client.projects({ projectKey }).issues.archived.get();
      return res.data!;
    }

    it('archives an issue: off the board, on the archived list, archivedAt set', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner.issues({ issueId: issue.id }).archive.post();
      expect(res.status).toBe(200);
      expect(res.data?.archivedAt).toBeTruthy();

      expect((await issuesOf(asOwner)).map((i) => i.id)).not.toContain(issue.id);
      expect((await archivedOf(asOwner)).map((i) => i.id)).toContain(issue.id);
    });

    it('restores an archived issue back onto the board', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      await asOwner.issues({ issueId: issue.id }).archive.post();

      const res = await asOwner.issues({ issueId: issue.id }).restore.post();
      expect(res.status).toBe(200);
      expect(res.data?.archivedAt).toBeNull();

      expect((await issuesOf(asOwner)).map((i) => i.id)).toContain(issue.id);
      expect((await archivedOf(asOwner)).map((i) => i.id)).not.toContain(issue.id);
    });

    it('records an archived entry in the feed', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      await asOwner.issues({ issueId: issue.id }).archive.post();

      const res = await asOwner.issues({ issueId: issue.id }).feed.get({ query: {} });
      expect(res.data?.items.some((i) => i.action === 'archived')).toBe(true);
    });

    it('returns 404 archiving a missing issue', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.issues({ issueId: 999999 }).archive.post();
      expect(res.status).toBe(404);
    });

    it('denies archive to a non-member with 403', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider.issues({ issueId: issue.id }).archive.post();
      expect(res.status).toBe(403);
    });
  });

  // PUT /issues/:issueId/fields/:fieldId sets one custom field's value. Read back
  // through GET /issues/:issueId (the `fields` array).
  describe('custom field values', () => {
    async function fieldValue(client: Api, issueId: number, fieldId: number) {
      const res = await client.issues({ issueId }).get();
      return res.data?.fields.find((f) => f.fieldId === fieldId);
    }

    // A project-wide field (no issueTypeId) of a second project, which must stay
    // invisible to the issues of the first one.
    async function foreignField(client: Api) {
      await createProject(client, { key: 'OPS', name: 'Operations' });
      const res = await client
        .projects({ projectKey: 'OPS' })
        ['custom-fields'].post({ name: 'Source URL', fieldType: 'text' });
      return res.data!;
    }

    it('sets a text field value', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Notes', fieldType: 'text' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'hello' });
      expect(put.status).toBe(200);
      expect(put.data).toMatchObject({ ok: true });

      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe('hello');
    });

    it('accepts a text value of 50000 characters and rejects a longer one', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Steps', fieldType: 'markdown' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const value = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });
      expect((await value.put({ value: 'x'.repeat(50_000) })).status).toBe(200);
      expect((await value.put({ value: 'x'.repeat(50_001) })).status).toBe(400);
    });

    // A member field holds a user id. Which users it offers is its scope: everyone
    // the project has, the people only, or the agents only.
    async function memberField(
      client: Api,
      name: string,
      memberScope: 'all' | 'humans' | 'agents',
    ) {
      const res = await client
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name, fieldType: 'member', memberScope });
      return res.data!;
    }

    async function createAgentUserId(client: Api) {
      const res = await createAgent(client, 'MKT', {
        name: 'Bot',
        username: 'bot',
        kind: 'external',
      });
      return res.data!.agent.userId;
    }

    it('sets a member field to a project member', async () => {
      const { asOwner, ownerUserId, columnId } = await setupProject();
      const field = await memberField(asOwner, 'Reviewer', 'all');
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: ownerUserId });
      expect(put.status).toBe(200);

      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe(ownerUserId);
    });

    it('clears a member field with a null value', async () => {
      const { asOwner, ownerUserId, columnId } = await setupProject();
      const field = await memberField(asOwner, 'Reviewer', 'all');
      const issue = (await createIssue(asOwner, columnId)).data!;
      const fields = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });

      await fields.put({ value: ownerUserId });
      expect((await fields.put({ value: null })).status).toBe(200);
      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBeNull();
    });

    it('rejects a member field value that is not a member of the project', async () => {
      const { asOwner, columnId } = await setupProject();
      const outsider = await signUpTestUser();
      const field = await memberField(asOwner, 'Reviewer', 'all');
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: outsider.userId });
      expect(put.status).toBe(400);
    });

    it('rejects an agent in a field scoped to the people', async () => {
      const { asOwner, columnId } = await setupProject();
      const agentUserId = await createAgentUserId(asOwner);
      const field = await memberField(asOwner, 'Reviewer', 'humans');
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: agentUserId });
      expect(put.status).toBe(400);
    });

    it('rejects a member in a field scoped to the agents', async () => {
      const { asOwner, ownerUserId, columnId } = await setupProject();
      const field = await memberField(asOwner, 'Runner', 'agents');
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: ownerUserId });
      expect(put.status).toBe(400);
    });

    it('accepts an agent in a field scoped to the agents', async () => {
      const { asOwner, columnId } = await setupProject();
      const agentUserId = await createAgentUserId(asOwner);
      const field = await memberField(asOwner, 'Runner', 'agents');
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: agentUserId });
      expect(put.status).toBe(200);
      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe(agentUserId);
    });

    it("sets a select field's option ids", async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner.projects({ projectKey: 'MKT' })['custom-fields'].post({
          name: 'Priority',
          fieldType: 'select',
          options: ['Low', 'High'],
        })
      ).data!;
      const optionId = field.options[1].id;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ optionIds: [optionId] });
      expect(put.status).toBe(200);

      expect((await fieldValue(asOwner, issue.id, field.id))?.optionIds).toEqual([optionId]);
    });

    it('stores a repeated option id once and logs the change', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner.projects({ projectKey: 'MKT' })['custom-fields'].post({
          name: 'Areas',
          fieldType: 'multi_select',
          options: ['Web', 'Api'],
        })
      ).data!;
      const [web, api] = field.options;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const value = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });
      await value.put({ optionIds: [web.id] });

      const put = await value.put({ optionIds: [api.id, api.id] });
      expect(put.status).toBe(200);

      expect((await fieldValue(asOwner, issue.id, field.id))?.optionIds).toEqual([api.id]);
      const feed = await asOwner.issues({ issueId: issue.id }).feed.get({ query: { limit: 100 } });
      const logged = feed.data!.items.filter(
        (item) => item.kind === 'activity' && item.action === 'field',
      );
      expect(logged).toHaveLength(2);
    });

    it('stores and reads back a number field value', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Points', fieldType: 'number' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 8 });
      expect(put.status).toBe(200);

      // The number column stores a string. The service coerces it back to a number.
      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe(8);
    });

    it('stores and reads back a boolean field value', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Done', fieldType: 'boolean' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: true });
      expect(put.status).toBe(200);

      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe(true);
    });

    it('rejects a boolean field value that is not a boolean and keeps the stored one', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Done', fieldType: 'boolean' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const value = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });
      await value.put({ value: false });

      for (const sent of ['0', '1', 'yes', '', 1]) {
        expect((await value.put({ value: sent })).status).toBe(400);
      }
      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe(false);
    });

    it('reads "true" and "false" sent as strings', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Done', fieldType: 'boolean' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const value = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });

      for (const stored of [true, false]) {
        expect((await value.put({ value: String(stored) })).status).toBe(200);
        expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe(stored);
      }
    });

    // Treaty revives an ISO datetime into a Date, so the moment is compared, not
    // the shape it arrives in.
    function asIso(value: unknown): string {
      return new Date(value as string).toISOString();
    }

    it('stores and reads back a datetime field value', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Kickoff', fieldType: 'datetime' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: '2026-09-16T07:30:00.000Z' });
      expect(put.status).toBe(200);

      const stored = await fieldValue(asOwner, issue.id, field.id);
      expect(asIso(stored?.value)).toBe('2026-09-16T07:30:00.000Z');
      expect(stored?.valueEnd).toBeNull();
    });

    it('stores and reads back both ends of a datetime range', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Slot', fieldType: 'datetime_range' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: '2026-09-16T07:30:00.000Z', valueEnd: '2026-09-16T09:30:00.000Z' });
      expect(put.status).toBe(200);

      const stored = await fieldValue(asOwner, issue.id, field.id);
      expect(asIso(stored?.value)).toBe('2026-09-16T07:30:00.000Z');
      expect(asIso(stored?.valueEnd)).toBe('2026-09-16T09:30:00.000Z');
    });

    it('rejects an unparseable datetime', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Kickoff', fieldType: 'datetime' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'not-a-datetime' });
      expect(put.status).toBe(400);
    });

    it('rejects a datetime without a time of day', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Kickoff', fieldType: 'datetime' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: '2026-09-16' });
      expect(put.status).toBe(400);
    });

    it('rejects a range whose end is not after its start', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Slot', fieldType: 'datetime_range' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const fields = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });

      const equal = await fields.put({
        value: '2026-09-16T07:30:00.000Z',
        valueEnd: '2026-09-16T07:30:00.000Z',
      });
      expect(equal.status).toBe(400);

      const before = await fields.put({
        value: '2026-09-16T07:30:00.000Z',
        valueEnd: '2026-09-16T06:30:00.000Z',
      });
      expect(before.status).toBe(400);
    });

    it('rejects a range end without a start', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Slot', fieldType: 'datetime_range' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: null, valueEnd: '2026-09-16T09:30:00.000Z' });
      expect(put.status).toBe(400);
    });

    it('clears both ends of a datetime range when set to null', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Slot', fieldType: 'datetime_range' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const fields = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });
      await fields.put({
        value: '2026-09-16T07:30:00.000Z',
        valueEnd: '2026-09-16T09:30:00.000Z',
      });

      const cleared = await fields.put({ value: null });
      expect(cleared.status).toBe(200);

      const stored = await fieldValue(asOwner, issue.id, field.id);
      expect(stored?.value).toBeNull();
      expect(stored?.valueEnd).toBeNull();
    });

    it('clears a field value when set to null', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Notes', fieldType: 'text' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      const fields = asOwner.issues({ issueId: issue.id }).fields({ fieldId: field.id });

      await fields.put({ value: 'set' });
      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBe('set');

      const cleared = await fields.put({ value: null });
      expect(cleared.status).toBe(200);
      expect((await fieldValue(asOwner, issue.id, field.id))?.value).toBeNull();
    });

    it('rejects an invalid number for a number field', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Points', fieldType: 'number' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'not-a-number' });
      expect(put.status).toBe(400);
    });

    it('rejects a non-http url for a url field', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          ['custom-fields'].post({ name: 'Link', fieldType: 'url' })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'javascript:alert(1)' });
      expect(put.status).toBe(400);
    });

    it('rejects an option id of another field and keeps the current selection', async () => {
      const { asOwner, columnId } = await setupProject();
      const customFields = asOwner.projects({ projectKey: 'MKT' })['custom-fields'];
      const target = (
        await customFields.post({
          name: 'Priority',
          fieldType: 'select',
          options: ['Low', 'High'],
        })
      ).data!;
      const other = (
        await customFields.post({ name: 'Stage', fieldType: 'select', options: ['Draft'] })
      ).data!;
      const issue = (await createIssue(asOwner, columnId)).data!;
      await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: target.id })
        .put({ optionIds: [target.options[0].id] });

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: target.id })
        .put({ optionIds: [other.options[0].id] });
      expect(put.status).toBe(400);

      expect((await fieldValue(asOwner, issue.id, target.id))?.optionIds).toEqual([
        target.options[0].id,
      ]);
    });

    it("omits another project's field from the issue", async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignField(asOwner);
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner.issues({ issueId: issue.id }).get();
      expect(res.status).toBe(200);
      expect(res.data?.fields.map((f) => f.fieldId)).not.toContain(foreign.id);
    });

    it("returns 404 setting another project's field", async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignField(asOwner);
      const issue = (await createIssue(asOwner, columnId)).data!;

      const put = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: foreign.id })
        .put({ value: 'hello' });
      expect(put.status).toBe(404);
    });

    it('rejects a non-numeric field id', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const res = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: 'abc' as unknown as number })
        .put({ value: 'x' });
      expect(res.status).toBe(400);
    });
  });

  describe('board', () => {
    it('returns the active issues for a member', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Task' });

      const res = await asOwner.projects({ projectKey: 'MKT' }).issues.board.get();
      expect(res.status).toBe(200);
      expect(res.data?.issues).toHaveLength(1);
      expect(res.data?.issues[0]).toMatchObject({ title: 'Task' });
    });

    it('leaves the description out of each issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const created = await createIssue(asOwner, columnId, { description: 'Steps to reproduce' });

      const [issue] = await issuesOf(asOwner);
      expect(issue).toMatchObject({ id: created.data!.id, title: 'Task' });
      expect(issue).not.toHaveProperty('description');
      const full = await asOwner.issues({ issueId: created.data!.id }).get();
      expect(full.data?.description).toBe('Steps to reproduce');
    });

    it('denies a non-member with 403', async () => {
      await setupProject();
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider.projects({ projectKey: 'MKT' }).issues.board.get();
      expect(res.status).toBe(403);
    });
  });

  describe('search', () => {
    // GET /projects/:projectKey/issues/search — the light search behind the command
    // palette. Returns IssueSearchHit rows (no description/field values).
    function search(client: Api, query: Record<string, string | number>, projectKey = 'MKT') {
      return client.projects({ projectKey }).issues.search.get({ query });
    }

    it('refuses a value of allProjects other than true or false', async () => {
      const { asOwner } = await setupProject();
      expect((await search(asOwner, { q: 'x', allProjects: 'false' })).status).toBe(200);
      expect((await search(asOwner, { q: 'x', allProjects: 'yes' })).status).toBe(400);
    });

    it('searches a number no issue can have, and a NUL, as text', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Ticket 99999999999' });

      const number = await search(asOwner, { q: '99999999999' });
      expect(number.data!.map((i) => i.title)).toEqual(['Ticket 99999999999']);
      expect((await search(asOwner, { q: 'MKT-99999999999' })).data).toEqual([]);
      expect((await search(asOwner, { q: 'a\u0000b' })).data).toEqual([]);
    });

    it('reads regex characters in a query as text', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (await createIssue(asOwner, columnId, { title: 'C++ build' })).data!;
      await createIssue(asOwner, columnId, { title: 'Plain' });

      expect((await search(asOwner, { q: 'c++' })).data!.map((i) => i.id)).toEqual([hit.id]);
      expect((await search(asOwner, { q: '.*' })).data).toEqual([]);
      expect((await search(asOwner, { q: '(a|p)' })).data).toEqual([]);
    });

    it('reads the first ten words of a query', async () => {
      const { asOwner, columnId } = await setupProject();
      const ten = 'one two three four five six seven eight nine ten';
      const hit = (await createIssue(asOwner, columnId, { title: ten })).data!;
      await createIssue(asOwner, columnId, { title: 'Eleven' });

      const res = await search(asOwner, { q: `${ten} eleven` });
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
    });

    it('takes a fractional limit as a whole number', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Zephyr one' });
      await createIssue(asOwner, columnId, { title: 'Zephyr two' });

      const res = await search(asOwner, { q: 'zephyr', limit: 1.5 });
      expect(res.status).toBe(200);
      expect(res.data).toHaveLength(1);
    });

    it('refuses a query longer than 200 characters', async () => {
      const { asOwner } = await setupProject();
      expect((await search(asOwner, { q: 'a'.repeat(200) })).status).toBe(200);
      expect((await search(asOwner, { q: 'a'.repeat(201) })).status).toBe(400);
    });

    it('returns the estimate in points', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Zephyr rollout', estimatePoints: 3 });

      const res = await search(asOwner, { q: 'zephyr' });
      expect(res.data![0]).toMatchObject({ title: 'Zephyr rollout', estimatePoints: 3 });
    });

    it('matches by title and excludes non-matching issues', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (await createIssue(asOwner, columnId, { title: 'Zephyr rollout' })).data!;
      await createIssue(asOwner, columnId, { title: 'Unrelated task' });

      const res = await search(asOwner, { q: 'zephyr' });
      expect(res.status).toBe(200);
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
      expect(res.data![0]).toMatchObject({ identifier: hit.identifier, archived: false });
    });

    it('matches by description', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (
        await createIssue(asOwner, columnId, {
          title: 'Plain',
          description: 'contains quokka word',
        })
      ).data!;
      await createIssue(asOwner, columnId, { title: 'Other' });

      const res = await search(asOwner, { q: 'quokka' });
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
    });

    it.each([
      ['zephyr launch', true],
      ['launch zephyr', true],
      ['ZEPHYR  -  LAUNCH', true],
      ['zephyr quokka', true],
    ] as const)('matches every word of "%s" on its own: %p', async (q, matches) => {
      const { asOwner, columnId } = await setupProject();
      const hit = (
        await createIssue(asOwner, columnId, {
          title: 'Zephyr - launch',
          description: 'mentions a quokka',
        })
      ).data!;

      const res = await search(asOwner, { q });
      expect(res.data!.map((i) => i.id)).toEqual(matches ? [hit.id] : []);
    });

    it('takes only the issues with every word while there are some', async () => {
      const { asOwner, columnId } = await setupProject();
      const every = (await createIssue(asOwner, columnId, { title: 'Zephyr launch' })).data!;
      await createIssue(asOwner, columnId, { title: 'Zephyr rollout' });

      const res = await search(asOwner, { q: 'zephyr launch' });
      expect(res.data!.map((i) => i.id)).toEqual([every.id]);
    });

    it('falls back to issues with some words, more words and title words first', async () => {
      const { asOwner, columnId } = await setupProject();
      const two = (await createIssue(asOwner, columnId, { title: 'Zephyr launch' })).data!;
      const titleAndBody = (
        await createIssue(asOwner, columnId, { title: 'Zephyr', description: 'a launch' })
      ).data!;
      const title = (await createIssue(asOwner, columnId, { title: 'Launch' })).data!;
      const body = (
        await createIssue(asOwner, columnId, { title: 'Plain', description: 'the zephyr' })
      ).data!;
      await createIssue(asOwner, columnId, { title: 'Unrelated' });

      const res = await search(asOwner, { q: 'zephyr launch quokka' });
      expect(res.data!.map((i) => i.id)).toEqual([two.id, titleAndBody.id, title.id, body.id]);
    });

    it('ranks title hits above a more recently updated description hit', async () => {
      const { asOwner, columnId } = await setupProject();
      const title = (await createIssue(asOwner, columnId, { title: 'Zephyr - launch' })).data!;
      const description = (
        await createIssue(asOwner, columnId, {
          title: 'Plain',
          description: 'the zephyr launch notes',
        })
      ).data!;

      const res = await search(asOwner, { q: 'zephyr launch' });
      expect(res.data!.map((i) => i.id)).toEqual([title.id, description.id]);
    });

    it('ranks the exact title, then a title that starts with the query, then the rest', async () => {
      const { asOwner, columnId } = await setupProject();
      const exact = (await createIssue(asOwner, columnId, { title: 'Zephyr launch' })).data!;
      const prefix = (await createIssue(asOwner, columnId, { title: 'Zephyr launch plan' })).data!;
      const words = (await createIssue(asOwner, columnId, { title: 'Launch the zephyr' })).data!;

      const res = await search(asOwner, { q: 'zephyr launch' });
      expect(res.data!.map((i) => i.id)).toEqual([exact.id, prefix.id, words.id]);
    });

    it('ranks open issues above closed ones and archived ones last', async () => {
      const { asOwner, columnId } = await setupProject();
      const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
      const done = columns.find((c) => c.stateType === 'completed')!;
      const open = (await createIssue(asOwner, columnId, { title: 'Zephyr a' })).data!;
      const closed = (await createIssue(asOwner, done.id, { title: 'Zephyr b' })).data!;
      const archived = (await createIssue(asOwner, columnId, { title: 'Zephyr c' })).data!;
      await asOwner.issues({ issueId: archived.id }).archive.post();

      const res = await search(asOwner, { q: 'zephyr' });
      expect(res.data!.map((i) => i.id)).toEqual([open.id, closed.id, archived.id]);
    });

    it('matches a title word typed with a typo, from four letters', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (
        await createIssue(asOwner, columnId, {
          title: 'Deploy to staging',
          description: 'Run the pipeline',
        })
      ).data!;
      const runner = (await createIssue(asOwner, columnId, { title: 'Runner limits' })).data!;
      await createIssue(asOwner, columnId, { title: 'App settings' });
      await createIssue(asOwner, columnId, { title: 'Runs of the run' });

      const typo = await search(asOwner, { q: 'deplyo' });
      expect(typo.data!.map((i) => i.id)).toEqual([hit.id]);
      expect(typo.data![0]!.snippet).toBeNull();
      expect((await search(asOwner, { q: 'runer' })).data!.map((i) => i.id)).toEqual([runner.id]);
      expect((await search(asOwner, { q: 'apq' })).data).toEqual([]);
    });

    it('takes a typo only where its first letters start a title word', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Deployment method' });
      const hit = (await createIssue(asOwner, columnId, { title: 'Quokka facts' })).data!;

      const res = await search(asOwner, { q: 'ment quokka' });
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
    });

    it('matches a comment and quotes it', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (await createIssue(asOwner, columnId, { title: 'Plain' })).data!;
      await asOwner
        .issues({ issueId: hit.id })
        .comments.post({ body: 'The **quokka** escaped [again](https://example.com)' });

      const res = await search(asOwner, { q: 'quokka' });
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
      expect(res.data![0]!.snippet).toBe('The quokka escaped again');
    });

    it('quotes the text around a word the title lacks, and nothing when it lacks none found', async () => {
      const { asOwner, columnId } = await setupProject();
      const description = `${'zephyr '.repeat(10)}the quokka facts`;
      const hit = (await createIssue(asOwner, columnId, { title: 'Zephyr', description })).data!;

      const quoted = await search(asOwner, { q: 'zephyr quokka' });
      expect(quoted.data!.map((i) => [i.id, i.snippet])).toEqual([
        [hit.id, '…zephyr zephyr zephyr the quokka facts'],
      ]);
      const titleOnly = await search(asOwner, { q: 'zephyr launch' });
      expect(titleOnly.data!.map((i) => [i.id, i.snippet])).toEqual([[hit.id, null]]);
    });

    it('quotes the text that holds every word before one that holds some', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (
        await createIssue(asOwner, columnId, { title: 'Plain', description: 'error 413' })
      ).data!;
      await asOwner.issues({ issueId: hit.id }).comments.post({ body: 'Quokka upload: error 413' });

      const res = await search(asOwner, { q: 'quokka 413' });
      expect(res.data!.map((i) => [i.id, i.snippet])).toEqual([
        [hit.id, 'Quokka upload: error 413'],
      ]);
    });

    it('quotes the description around the match, and nothing for a title hit', async () => {
      const { asOwner, columnId } = await setupProject();
      const description = `${'lead '.repeat(20)}the quokka notes`;
      const body = (await createIssue(asOwner, columnId, { title: 'Plain', description })).data!;
      const title = (await createIssue(asOwner, columnId, { title: 'Quokka' })).data!;

      const res = await search(asOwner, { q: 'quokka' });
      expect(res.data!.map((i) => [i.id, i.snippet])).toEqual([
        [title.id, null],
        [body.id, '…lead lead lead lead lead the quokka notes'],
      ]);
    });

    it('carries the column and the assignee', async () => {
      const { asOwner, ownerUserId, columnId } = await setupProject();
      const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
      const column = columns.find((c) => c.id === columnId)!;
      await createIssue(asOwner, columnId, { title: 'Zephyr', assigneeUserId: ownerUserId });

      const res = await search(asOwner, { q: 'zephyr' });
      expect(res.data![0]).toMatchObject({
        column: { name: column.name, stateType: column.stateType, color: column.color },
        assignee: { name: expect.any(String), image: null },
      });
    });

    it('always includes archived issues, flagged as archived', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (await createIssue(asOwner, columnId, { title: 'Zephyr rollout' })).data!;
      await asOwner.issues({ issueId: hit.id }).archive.post();

      const res = await search(asOwner, { q: 'zephyr' });
      expect(res.status).toBe(200);
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
      expect(res.data![0]).toMatchObject({ archived: true });
    });

    it('matches by issue number, plainly and as KEY-42, but not another key', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId, { title: 'Numbered' })).data!;
      const seq = issue.sequenceNumber;

      expect((await search(asOwner, { q: String(seq) })).data!.map((i) => i.id)).toContain(
        issue.id,
      );
      expect((await search(asOwner, { q: `MKT-${seq}` })).data!.map((i) => i.id)).toContain(
        issue.id,
      );
      // A different project key does not match the number.
      expect((await search(asOwner, { q: `OTHER-${seq}` })).data!.map((i) => i.id)).not.toContain(
        issue.id,
      );
    });

    it('matches by a scalar custom field text value', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner.projects({ projectKey: 'MKT' })['custom-fields'].post({
          name: 'Notes',
          fieldType: 'text',
        })
      ).data!;
      const issue = (await createIssue(asOwner, columnId, { title: 'Plain title' })).data!;
      await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'narwhal note' });

      const res = await search(asOwner, { q: 'narwhal' });
      expect(res.data!.map((i) => i.id)).toEqual([issue.id]);
    });

    it('matches by a select option label', async () => {
      const { asOwner, columnId } = await setupProject();
      const field = (
        await asOwner.projects({ projectKey: 'MKT' })['custom-fields'].post({
          name: 'Severity',
          fieldType: 'select',
          options: ['Trivial', 'Critical'],
        })
      ).data!;
      const issue = (await createIssue(asOwner, columnId, { title: 'Plain title' })).data!;
      await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ optionIds: [field.options[1].id] });

      const res = await search(asOwner, { q: 'critical' });
      expect(res.data!.map((i) => i.id)).toEqual([issue.id]);
    });

    it('caps the result count at limit', async () => {
      const { asOwner, columnId } = await setupProject();
      for (let i = 0; i < 3; i++) await createIssue(asOwner, columnId, { title: `Item ${i}` });

      const res = await search(asOwner, { q: 'item', limit: 2 });
      expect(res.data!.length).toBe(2);
    });

    it('matches LIKE metacharacters literally', async () => {
      const { asOwner, columnId } = await setupProject();
      const hit = (await createIssue(asOwner, columnId, { title: '50% off deal' })).data!;
      await createIssue(asOwner, columnId, { title: 'no discount' });

      const res = await search(asOwner, { q: '50%' });
      expect(res.data!.map((i) => i.id)).toEqual([hit.id]);
    });

    it('does not find issues from another project', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Kestrel here' });
      await createProject(asOwner, { key: 'OPS', name: 'Ops' });
      const opsCols = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns;
      await asOwner
        .projects({ projectKey: 'OPS' })
        .issues.post({ columnId: opsCols[0].id, title: 'Kestrel there' });

      const res = await search(asOwner, { q: 'kestrel' });
      expect(res.data!.every((i) => i.identifier.startsWith('MKT-'))).toBe(true);
      expect(res.data!.length).toBe(1);
    });

    it('denies a non-member', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Secret' });
      const outsider = authedApi((await signUpTestUser()).cookie);

      expect((await search(outsider, { q: 'secret' })).status).toBe(403);
    });
  });

  describe('list (filters)', () => {
    // GET /projects/:projectKey/issues — the filtered list (no text query). Same
    // IssueSearchHit rows as search.
    function list(client: Api, query: Record<string, string | number> = {}, projectKey = 'MKT') {
      return client.projects({ projectKey }).issues.get({ query });
    }

    it('pages a filtered array with startingAfter and returns an empty final page', async () => {
      const { asOwner, columnId, columnIds } = await setupProject();
      const first = (await createIssue(asOwner, columnId)).data!;
      await createIssue(asOwner, columnIds[1]);
      const last = (await createIssue(asOwner, columnId)).data!;
      const query = { columnId, sort: 'position', limit: 1 };

      const page1 = await list(asOwner, query);
      expect(page1.status).toBe(200);
      expect(page1.data!.map((i) => i.id)).toEqual([first.id]);
      const fromZero = await list(asOwner, { ...query, startingAfter: 0 });
      expect(fromZero.status).toBe(200);
      expect(fromZero.data).toEqual(page1.data);
      const page2 = await list(asOwner, { ...query, startingAfter: page1.data![0].id });
      expect(page2.status).toBe(200);
      expect(page2.data!.map((i) => i.id)).toEqual([last.id]);
      const end = await list(asOwner, { ...query, startingAfter: page2.data![0].id });
      expect(end.status).toBe(200);
      expect(end.data).toEqual([]);
    });

    it('rejects invalid startingAfter ids', async () => {
      const { asOwner } = await setupProject();
      for (const startingAfter of ['abc', '', 'null', -1, 1.5, 2_147_483_648]) {
        expect((await list(asOwner, { startingAfter })).status).toBe(400);
      }
    });

    it('rejects missing or ineligible startingAfter anchors with the same error', async () => {
      const { asOwner, columnId } = await setupProject();
      const filtered = (await createIssue(asOwner, columnId)).data!;
      const archived = (await createIssue(asOwner, columnId)).data!;
      const deleted = (await createIssue(asOwner, columnId)).data!;
      expect((await asOwner.issues({ issueId: archived.id }).archive.post()).status).toBe(200);
      expect((await asOwner.issues({ issueId: deleted.id }).delete()).status).toBe(204);
      const outsider = authedApi((await signUpTestUser()).cookie);
      await createProject(outsider, { key: 'OPS', name: 'Operations' });
      const ops = outsider.projects({ projectKey: 'OPS' });
      const foreign = (
        await ops.issues.post({ columnId: (await ops.get()).data!.columns[0].id, title: 'Private' })
      ).data!;
      const label = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'keep' }))
        .data!;
      const queries: Record<string, string | number>[] = [
        { startingAfter: 2_147_483_647 },
        { startingAfter: deleted.id },
        { startingAfter: foreign.id },
        { startingAfter: archived.id },
        { startingAfter: filtered.id, labelIds: String(label.id) },
      ];
      for (const query of queries) {
        const res = await list(asOwner, query);
        expect(res.status).toBe(400);
        expect(res.error?.value).toEqual({ error: 'Invalid startingAfter issue ID' });
      }
    });

    async function expectIssuePages(client: Api, query: Record<string, string>, ids: number[]) {
      const pageQuery: Record<string, string | number> = { ...query, limit: 1 };
      for (const id of ids) {
        const res = await list(client, pageQuery);
        expect(res.status).toBe(200);
        expect(res.data!.map((i) => i.id)).toEqual([id]);
        pageQuery.startingAfter = res.data![0].id;
      }
      const end = await list(client, pageQuery);
      expect(end.status).toBe(200);
      expect(end.data).toEqual([]);
    }

    it('keeps startingAfter in timestamp order down to PostgreSQL microseconds', async () => {
      const { asOwner, columnId } = await setupProject();
      // The API dates cannot set sub-millisecond times or force a tie.
      const ids = [];
      for (const micros of ['000003', '000002', '000001', '000003']) {
        const { id } = (await createIssue(asOwner, columnId)).data!;
        const time = sql`${`2026-03-05T00:00:00.${micros}Z`}::timestamptz`;
        await db.update(issue).set({ createdAt: time, updatedAt: time }).where(eq(issue.id, id));
        ids.push(id);
      }
      const [a, b, c, d] = ids;
      await expectIssuePages(asOwner, {}, [d, a, b, c]);
      await expectIssuePages(asOwner, { sort: 'updated' }, [c, b, a, d]);
      await expectIssuePages(asOwner, { sort: 'created', dir: 'desc' }, [d, a, b, c]);
    });

    it('pages startingAfter through equal and null due dates and priority ranks in both directions', async () => {
      const { asOwner, columnId } = await setupProject();
      const make = async (patch?: Record<string, unknown>) =>
        (await createIssue(asOwner, columnId, patch)).data!.id;
      const late = await make({ dueDate: '2026-03-10', priority: 'urgent' });
      const unset = await make();
      const early = await make({ dueDate: '2026-03-05', priority: 'low' });
      const tie = await make({ dueDate: '2026-03-05', priority: 'low' });
      const lastUnset = await make();
      await expectIssuePages(asOwner, { sort: 'dueDate' }, [early, tie, late, unset, lastUnset]);
      await expectIssuePages(asOwner, { sort: 'dueDate', dir: 'desc' }, [
        late,
        tie,
        early,
        lastUnset,
        unset,
      ]);
      await expectIssuePages(asOwner, { sort: 'priority' }, [late, early, tie, unset, lastUnset]);
      await expectIssuePages(asOwner, { sort: 'priority', dir: 'desc' }, [
        tie,
        early,
        late,
        lastUnset,
        unset,
      ]);
    });

    it('pages startingAfter beyond 500 tied rows with archived issues included', async () => {
      const { asOwner, columnId } = await setupProject();
      const projectId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project.id;
      // A bulk insert gives every created_at the same value without 502 API writes.
      await db.execute(sql`
        insert into "issue" (project_id, sequence_number, column_id, title, archived_at)
        select ${projectId}, n, ${columnId}, 'Tied', case when n % 2 = 0 then now() end
        from generate_series(1, 502) n
      `);
      const filters = { sort: 'created', includeArchived: 'true' };
      const defaultPage = await list(asOwner, filters);
      expect(defaultPage.status).toBe(200);
      expect(defaultPage.data).toHaveLength(50);
      const query = { ...filters, limit: 501 };
      const first = await list(asOwner, query);
      expect(first.status).toBe(200);
      expect(first.data).toHaveLength(500);
      expect(first.data![499].archived).toBe(true);
      const next = await list(asOwner, { ...query, startingAfter: first.data![499].id });
      expect(next.status).toBe(200);
      expect(next.data).toHaveLength(2);
      const rows = [...first.data!, ...next.data!];
      const ids = rows.map((i) => i.id);
      expect(ids).toEqual([...new Set(ids)].sort((a, b) => a - b));
      expect(rows.filter((i) => i.archived)).toHaveLength(251);
    });

    it('lists active issues by default and excludes archived', async () => {
      const { asOwner, columnId } = await setupProject();
      const active = (await createIssue(asOwner, columnId, { title: 'Active' })).data!;
      const gone = (await createIssue(asOwner, columnId, { title: 'Archived one' })).data!;
      await asOwner.issues({ issueId: gone.id }).archive.post();

      const res = await list(asOwner);
      expect(res.status).toBe(200);
      const ids = res.data!.map((i) => i.id);
      expect(ids).toContain(active.id);
      expect(ids).not.toContain(gone.id);
    });

    it('includes archived when includeArchived is set', async () => {
      const { asOwner, columnId } = await setupProject();
      const gone = (await createIssue(asOwner, columnId, { title: 'Archived one' })).data!;
      await asOwner.issues({ issueId: gone.id }).archive.post();

      const res = await list(asOwner, { includeArchived: 'true' });
      expect(res.data!.map((i) => i.id)).toContain(gone.id);
      expect(res.data!.find((i) => i.id === gone.id)?.archived).toBe(true);
    });

    it('lists only the given ids', async () => {
      const { asOwner, columnId } = await setupProject();
      const a = (await createIssue(asOwner, columnId, { title: 'A' })).data!;
      const b = (await createIssue(asOwner, columnId, { title: 'B' })).data!;
      await createIssue(asOwner, columnId, { title: 'C' });

      const res = await list(asOwner, { ids: `${a.id},${b.id},1.5,-1,99999999999,abc` });
      expect(res.data!.map((i) => i.id).sort()).toEqual([a.id, b.id].sort());
      // A list with no id left means "any", as an empty filter does.
      expect((await list(asOwner, { ids: 'abc' })).data).toHaveLength(3);
    });

    it('filters by column id', async () => {
      const { asOwner, columnId, columnIds } = await setupProject();
      const here = (await createIssue(asOwner, columnId, { title: 'Here' })).data!;
      await createIssue(asOwner, columnIds[1], { title: 'Elsewhere' });

      const res = await list(asOwner, { columnId });
      expect(res.data!.map((i) => i.id)).toContain(here.id);
      expect(res.data!.every((i) => i.columnId === columnId)).toBe(true);
    });

    it('applies the labelIds filter with AND semantics', async () => {
      const { asOwner, columnId } = await setupProject();
      const a = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'a' })).data!;
      const b = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'b' })).data!;
      const both = (await createIssue(asOwner, columnId, { title: 'Both', labelIds: [a.id, b.id] }))
        .data!;
      const onlyA = (await createIssue(asOwner, columnId, { title: 'OnlyA', labelIds: [a.id] }))
        .data!;

      const res = await list(asOwner, { labelIds: `${a.id},${b.id}` });
      const ids = res.data!.map((i) => i.id);
      expect(ids).toContain(both.id);
      expect(ids).not.toContain(onlyA.id);
    });

    // A block is a relation between two issues, which no text search reaches.
    describe('blocked', () => {
      async function blockedSetup() {
        const { asOwner } = await setupProject();
        const view = await asOwner.projects({ projectKey: 'MKT' }).get();
        const column = (stateType: string) =>
          view.data!.columns.find((c) => c.stateType === stateType)!.id;
        const make = async (title: string, stateType = 'backlog', patch = {}) =>
          (await createIssue(asOwner, column(stateType), { title, ...patch })).data!.id;
        const block = (blocker: number, held: number) =>
          asOwner.issues({ issueId: blocker }).links.post({ targetIssueId: held, kind: 'blocks' });
        const blockedTitles = async (query: Record<string, string> = { blocked: 'true' }) =>
          (await list(asOwner, query)).data!.map((i) => i.title);
        return { asOwner, make, block, blockedTitles };
      }

      it('lists the issues an open issue blocks, not the blocker or an unlinked issue', async () => {
        const { make, block, blockedTitles } = await blockedSetup();
        const blocker = await make('Blocker', 'started');
        await block(blocker, await make('Held up'));
        await make('Free');

        expect(await blockedTitles()).toEqual(['Held up']);
      });

      it('reads the relation from either side', async () => {
        const { asOwner, make, blockedTitles } = await blockedSetup();
        const blocker = await make('Blocker');
        const held = await make('Held up');
        await asOwner
          .issues({ issueId: held })
          .links.post({ targetIssueId: blocker, kind: 'blocked_by' });

        expect(await blockedTitles()).toEqual(['Held up']);
      });

      it('leaves out an issue whose blocker is completed, canceled or archived', async () => {
        const { asOwner, make, block, blockedTitles } = await blockedSetup();
        await block(await make('Done', 'completed'), await make('After done'));
        await block(await make('Dropped', 'canceled'), await make('After dropped'));
        const archived = await make('Archived');
        await block(archived, await make('After archived'));
        await asOwner.issues({ issueId: archived }).archive.post();

        expect(await blockedTitles()).toEqual([]);
      });

      it('keeps an issue that one of its blockers still holds up', async () => {
        const { make, block, blockedTitles } = await blockedSetup();
        const held = await make('Held up');
        await block(await make('Done', 'completed'), held);
        await block(await make('Open'), held);

        expect(await blockedTitles()).toEqual(['Held up']);
      });

      it('combines with the other filters', async () => {
        const { make, block, blockedTitles } = await blockedSetup();
        const blocker = await make('Blocker');
        await block(blocker, await make('Held up'));
        const urgent = await make('Held up, urgent', 'backlog', { priority: 'urgent' });
        await block(blocker, urgent);

        expect(await blockedTitles({ blocked: 'true', priority: 'urgent' })).toEqual([
          'Held up, urgent',
        ]);
      });

      it('does not filter for any other value', async () => {
        const { make, block, blockedTitles } = await blockedSetup();
        await block(await make('Blocker'), await make('Held up'));

        expect((await blockedTitles({ blocked: 'false' })).sort()).toEqual(['Blocker', 'Held up']);
        expect((await blockedTitles({ blocked: '' })).sort()).toEqual(['Blocker', 'Held up']);
      });
    });

    it('ignores placeholder 0 ids and empty strings (LLM-filled defaults)', async () => {
      const { asOwner, columnId } = await setupProject();
      const one = (await createIssue(asOwner, columnId, { title: 'Real one' })).data!;

      // A tool-calling model tends to fill every optional field: 0 for numeric ids,
      // "" for strings. These must mean "any", not a filter on id 0 / empty priority.
      const res = await list(asOwner, {
        columnId: 0,
        typeId: 0,
        initiativeId: 0,
        priority: '',
        dueFrom: '',
        dueTo: '',
      });
      expect(res.status).toBe(200);
      expect(res.data!.map((i) => i.id)).toContain(one.id);
    });

    it('refuses an unknown priority filter and names the known ones', async () => {
      const { asOwner } = await setupProject();
      const res = await list(asOwner, { priority: 'Urgent' as never });
      expect(res.status).toBe(400);
      expect(res.error!.value).toEqual({
        error: "Expected string to match '^(urgent|high|medium|low)?$'",
      } as never);
    });

    it('returns the dates, with completedAt set once the issue is completed', async () => {
      const { asOwner, columnId } = await setupProject();
      const one = (await createIssue(asOwner, columnId, { title: 'Dated' })).data!;

      const before = (await list(asOwner)).data!.find((i) => i.id === one.id)!;
      expect(before.createdAt).toBeInstanceOf(Date);
      expect(before.updatedAt).toBeInstanceOf(Date);
      expect(before.completedAt).toBeNull();

      const view = await asOwner.projects({ projectKey: 'MKT' }).get();
      const done = view.data!.columns.find((c) => c.stateType === 'completed')!.id;
      await asOwner.issues({ issueId: one.id }).patch({ columnId: done });

      const after = (await list(asOwner)).data!.find((i) => i.id === one.id)!;
      expect(after.completedAt).toBeInstanceOf(Date);
    });

    it('returns the time, the status time and the parent', async () => {
      const { asOwner, columnId, columnIds } = await setupProject();
      const parent = (await createIssue(asOwner, columnId, { title: 'Parent' })).data!;
      const child = (
        await createIssue(asOwner, columnId, {
          title: 'Child',
          parentId: parent.id,
          estimateMinutes: 120,
        })
      ).data!;
      const spentOn = new Date().toISOString().slice(0, 10);
      await asOwner.issues({ issueId: child.id }).worklogs.post({ minutes: 30, spentOn });
      await asOwner.issues({ issueId: child.id }).worklogs.post({ minutes: 15, spentOn });

      const before = (await list(asOwner)).data!;
      expect(before.find((i) => i.id === parent.id)).toMatchObject({
        parent: null,
        estimateMinutes: null,
        loggedMinutes: 0,
      });
      const fresh = before.find((i) => i.id === child.id)!;
      expect(fresh).toMatchObject({
        parent: { id: parent.id, identifier: parent.identifier, title: 'Parent' },
        estimateMinutes: 120,
        loggedMinutes: 45,
      });
      const full = async () => (await asOwner.issues({ issueId: child.id }).get()).data!;
      expect(fresh.statusSince).toEqual((await full()).statusSince);

      await asOwner.issues({ issueId: child.id }).patch({ columnId: columnIds[1] });
      const moved = (await list(asOwner)).data!.find((i) => i.id === child.id)!;
      expect(moved.statusSince).toEqual((await full()).statusSince);
      expect(moved.statusSince).not.toEqual(fresh.statusSince);
    });

    it('returns the estimate in points, a fraction too', async () => {
      const { asOwner, columnId } = await setupProject();
      const sized = (await createIssue(asOwner, columnId, { title: 'Sized', estimatePoints: 0.5 }))
        .data!;
      const bare = (await createIssue(asOwner, columnId, { title: 'Bare' })).data!;

      const rows = (await list(asOwner)).data!;
      expect(rows.find((i) => i.id === sized.id)).toMatchObject({ estimatePoints: 0.5 });
      expect(rows.find((i) => i.id === bare.id)).toMatchObject({ estimatePoints: null });
    });

    it('filters by created and updated time', async () => {
      const { asOwner, columnId } = await setupProject();
      const one = (await createIssue(asOwner, columnId, { title: 'Timed' })).data!;
      const past = new Date(Date.now() - 60_000).toISOString();
      const future = new Date(Date.now() + 60_000).toISOString();

      const ids = async (query: Record<string, string>) =>
        (await list(asOwner, query)).data!.map((i) => i.id);
      expect(await ids({ createdFrom: past, createdTo: future })).toContain(one.id);
      expect(await ids({ createdFrom: future })).not.toContain(one.id);
      expect(await ids({ updatedFrom: past })).toContain(one.id);
      expect(await ids({ updatedTo: past })).not.toContain(one.id);
      expect(await ids({ updatedFrom: '' })).toContain(one.id);
    });

    it('rejects a time filter that does not parse', async () => {
      const { asOwner } = await setupProject();
      expect((await list(asOwner, { updatedFrom: 'last week' })).status).toBe(400);
    });

    describe('sort', () => {
      const ids = async (client: Api, query: Record<string, string | number>) =>
        (await list(client, query)).data!.map((i) => i.id);

      it('orders a column by position the way the board does, with each position', async () => {
        const { asOwner, columnId, columnIds } = await setupProject();
        const first = (await createIssue(asOwner, columnId, { title: 'First' })).data!;
        const second = (await createIssue(asOwner, columnId, { title: 'Second' })).data!;
        const third = (await createIssue(asOwner, columnId, { title: 'Third' })).data!;
        await asOwner.issues({ issueId: third.id }).patch({ position: first.position + 1 });
        // A move between columns keeps the position, so this card ties with the first one.
        const moved = (await createIssue(asOwner, columnIds[1], { title: 'Moved' })).data!;
        await asOwner.issues({ issueId: moved.id }).patch({ columnId });

        const board = (await issuesOf(asOwner)).filter((i) => i.columnId === columnId);
        const res = await list(asOwner, { columnId, sort: 'position' });
        expect(res.data!.map((i) => i.id)).toEqual(board.map((i) => i.id));
        expect(res.data!.map((i) => i.id)).toEqual([first.id, moved.id, third.id, second.id]);
        expect(res.data![1]!.position).toBe(first.position);
        expect(res.data![2]!.position).toBe(first.position + 1);
        expect(await ids(asOwner, { columnId, sort: 'position', dir: 'desc' })).toEqual([
          second.id,
          third.id,
          moved.id,
          first.id,
        ]);
      });

      it('puts issues without a due date or a priority last in both directions', async () => {
        const { asOwner, columnId } = await setupProject();
        const late = (await createIssue(asOwner, columnId, { dueDate: '2026-03-10' })).data!;
        const early = (await createIssue(asOwner, columnId, { dueDate: '2026-03-05' })).data!;
        const unset = (await createIssue(asOwner, columnId)).data!;
        await asOwner.issues({ issueId: late.id }).patch({ priority: 'urgent' });
        await asOwner.issues({ issueId: early.id }).patch({ priority: 'low' });

        expect(await ids(asOwner, { sort: 'dueDate' })).toEqual([early.id, late.id, unset.id]);
        expect(await ids(asOwner, { sort: 'dueDate', dir: 'desc' })).toEqual([
          late.id,
          early.id,
          unset.id,
        ]);
        expect(await ids(asOwner, { sort: 'priority' })).toEqual([late.id, early.id, unset.id]);
        expect(await ids(asOwner, { sort: 'priority', dir: 'desc' })).toEqual([
          early.id,
          late.id,
          unset.id,
        ]);
      });

      it('orders by creation and by update, and keeps the newest update first by default', async () => {
        const { asOwner, columnId } = await setupProject();
        const older = (await createIssue(asOwner, columnId, { title: 'Older' })).data!;
        const newer = (await createIssue(asOwner, columnId, { title: 'Newer' })).data!;
        await asOwner.issues({ issueId: older.id }).patch({ title: 'Older, edited' });

        expect(await ids(asOwner, { sort: 'created' })).toEqual([older.id, newer.id]);
        expect(await ids(asOwner, { sort: 'created', dir: 'desc' })).toEqual([newer.id, older.id]);
        expect(await ids(asOwner, { sort: 'updated' })).toEqual([newer.id, older.id]);
        expect(await ids(asOwner, {})).toEqual([older.id, newer.id]);
      });

      it('rejects an unknown sort or direction', async () => {
        const { asOwner } = await setupProject();
        expect((await list(asOwner, { sort: 'title' })).status).toBe(400);
        expect((await list(asOwner, { sort: 'position', dir: 'up' })).status).toBe(400);
      });
    });

    it('denies a non-member', async () => {
      const { asOwner, columnId } = await setupProject();
      await createIssue(asOwner, columnId, { title: 'Secret' });
      const outsider = authedApi((await signUpTestUser()).cookie);

      expect((await list(outsider)).status).toBe(403);
    });
  });

  describe('bulk actions', () => {
    it('applies one patch to every listed issue', async () => {
      const { asOwner, columnId, columnIds } = await setupProject();
      const a = (await createIssue(asOwner, columnId)).data!;
      const b = (await createIssue(asOwner, columnId)).data!;
      const target = columnIds[2];

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.patch({ ids: [a.id, b.id], patch: { columnId: target } });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ updated: 2 });

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === a.id)?.columnId).toBe(target);
      expect(list.find((i) => i.id === b.id)?.columnId).toBe(target);
    });

    it('adds labels to every listed issue, keeping existing ones', async () => {
      const { asOwner, columnId } = await setupProject();
      const a = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'a' })).data!;
      const b = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'b' })).data!;
      const one = (await createIssue(asOwner, columnId, { labelIds: [a.id] })).data!;
      const two = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.labels.post({ ids: [one.id, two.id], add: [b.id] });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ updated: 2 });

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === one.id)?.labelIds.sort()).toEqual([a.id, b.id].sort());
      expect(list.find((i) => i.id === two.id)?.labelIds).toEqual([b.id]);
    });

    it("rejects a bulk move to another project's column", async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignProject(asOwner);
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.patch({ ids: [issue.id], patch: { columnId: foreign.columnId } });
      expect(res.status).toBe(400);

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === issue.id)?.columnId).toBe(columnId);
    });

    it("does not reveal another project's full column through the WIP check", async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignProject(asOwner);
      await asOwner
        .projects({ projectKey: 'OPS' })
        .issues.post({ columnId: foreign.columnId, title: 'Occupant' });
      await asOwner
        .projects({ projectKey: 'OPS' })
        .columns({ columnId: foreign.columnId })
        .patch({ name: 'Ops Secret Lane', wipLimit: 1, wipMode: 'hard' });
      const issue = (await createIssue(asOwner, columnId)).data!;

      // The column check runs before the WIP check, so a full foreign column is
      // refused as a foreign column, not as a full one.
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.patch({ ids: [issue.id], patch: { columnId: foreign.columnId } });
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.error?.value)).not.toContain('Ops Secret Lane');
    });

    it("rejects a bulk add of another project's label", async () => {
      const { asOwner, columnId } = await setupProject();
      const foreign = await foreignLabel(asOwner);
      const issue = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.labels.post({ ids: [issue.id], add: [foreign.id] });
      expect(res.status).toBe(400);

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === issue.id)?.labelIds).toEqual([]);
    });

    it('archives every listed issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const a = (await createIssue(asOwner, columnId)).data!;
      const b = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.archive.post({ ids: [a.id, b.id] });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ archived: 2 });

      const list = await issuesOf(asOwner);
      expect(list.map((i) => i.id)).not.toContain(a.id);
      expect(list.map((i) => i.id)).not.toContain(b.id);
    });

    it('deletes every listed issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const a = (await createIssue(asOwner, columnId)).data!;
      const b = (await createIssue(asOwner, columnId)).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.delete.post({ ids: [a.id, b.id] });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ deleted: 2 });

      expect((await asOwner.issues({ issueId: a.id }).get()).status).toBe(404);
      expect((await asOwner.issues({ issueId: b.id }).get()).status).toBe(404);
    });

    it('ignores ids that belong to another project', async () => {
      const { asOwner, columnId } = await setupProject();
      const mine = (await createIssue(asOwner, columnId)).data!;
      // A second project owned by the same user; its issue must not be touched by a
      // bulk action scoped to the first project.
      await createProject(asOwner, { key: 'OPS', name: 'Ops' });
      const opsColumn = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns[0].id;
      const foreign = (
        await asOwner
          .projects({ projectKey: 'OPS' })
          .issues.post({ columnId: opsColumn, title: 'X' })
      ).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.archive.post({ ids: [mine.id, foreign.id] });
      expect(res.data).toMatchObject({ archived: 1 });

      // The foreign issue is still on its own board.
      expect((await issuesOf(asOwner, 'OPS')).map((i) => i.id)).toContain(foreign.id);
    });

    it('applies one patch to every issue named by key', async () => {
      const { asOwner, columnId, columnIds } = await setupProject();
      const a = (await createIssue(asOwner, columnId)).data!;
      const b = (await createIssue(asOwner, columnId)).data!;
      const target = columnIds[2];

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.patch({ keys: [a.identifier, b.identifier], patch: { columnId: target } });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ updated: 2 });

      const list = await issuesOf(asOwner);
      expect(list.find((i) => i.id === a.id)?.columnId).toBe(target);
      expect(list.find((i) => i.id === b.id)?.columnId).toBe(target);
    });

    it('ignores keys of another project and keys with no issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const mine = (await createIssue(asOwner, columnId)).data!;
      await createProject(asOwner, { key: 'OPS', name: 'Ops' });
      const opsColumn = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns[0].id;
      const foreign = (
        await asOwner
          .projects({ projectKey: 'OPS' })
          .issues.post({ columnId: opsColumn, title: 'X' })
      ).data!;

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.archive.post({ keys: [mine.identifier, foreign.identifier, 'MKT-999'] });
      expect(res.data).toMatchObject({ archived: 1 });

      expect((await issuesOf(asOwner, 'OPS')).map((i) => i.id)).toContain(foreign.id);
      expect((await issuesOf(asOwner)).map((i) => i.id)).not.toContain(mine.id);
    });

    it('takes either ids or keys', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const bulk = asOwner.projects({ projectKey: 'MKT' }).issues.bulk;

      const both = await bulk.patch({
        ids: [issue.id],
        keys: [issue.identifier],
        patch: { priority: 'high' },
      });
      expect(both.status).toBe(400);
      expect((await bulk.patch({ patch: { priority: 'high' } })).status).toBe(400);
      expect((await bulk.patch({ keys: ['mkt-1'], patch: { priority: 'high' } })).status).toBe(400);
    });

    it('rejects an empty id list', async () => {
      const { asOwner } = await setupProject();

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.bulk.patch({ ids: [], patch: { priority: 'high' } });
      expect(res.status).toBe(400);
    });

    it('denies a non-member', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const outsider = authedApi((await signUpTestUser()).cookie);

      expect(
        (
          await outsider
            .projects({ projectKey: 'MKT' })
            .issues.bulk.patch({ ids: [issue.id], patch: { priority: 'high' } })
        ).status,
      ).toBe(403);
      expect(
        (
          await outsider
            .projects({ projectKey: 'MKT' })
            .issues.bulk.delete.post({ ids: [issue.id] })
        ).status,
      ).toBe(403);
    });
  });

  // Each test holds a label write on a row lock of a test transaction (a label it locks or
  // deletes, or an issue it locks or changes), then sends the next write where there is one.
  describe('label writes at once', () => {
    async function threeLabels(client: Api) {
      const labels = client.projects({ projectKey: 'MKT' }).labels;
      const held = (await labels.post({ name: 'held' })).data!;
      const kept = (await labels.post({ name: 'kept' })).data!;
      const other = (await labels.post({ name: 'other' })).data!;
      return { held, kept, other };
    }

    it('runs two label edits of one issue one after the other', async () => {
      const { asOwner, columnId } = await setupProject();
      const { held, other } = await threeLabels(asOwner);
      const edit = asOwner.issues({ issueId: (await createIssue(asOwner, columnId)).data!.id });

      const requests = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM label WHERE id = ${held.id} FOR UPDATE`);
        const first = edit.patch({ labelIds: [held.id] });
        const pid = await blockedBy(tx, null);
        if (pid === null) throw new Error('Expected the first edit to be held');
        const second = send(() => edit.patch({ labelIds: [other.id] }));
        await blockedBy(tx, pid, () => second.done);
        return { first, second: second.response };
      });
      const [first, second] = await Promise.all([requests.first, requests.second]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      expect((await edit.get()).data!.labelIds).toEqual([other.id]);
    });

    it('keeps the labels when a label is deleted during the edit', async () => {
      const { asOwner, columnId } = await setupProject();
      const { held, kept } = await threeLabels(asOwner);
      const created = (await createIssue(asOwner, columnId, { labelIds: [kept.id] })).data!;
      const edit = asOwner.issues({ issueId: created.id });

      const { editing } = await db.transaction(async (tx) => {
        await tx.execute(sql`DELETE FROM label WHERE id = ${held.id}`);
        const editing = send(() => edit.patch({ labelIds: [kept.id, held.id] }));
        if ((await blockedBy(tx, null, () => editing.done)) === null)
          throw new Error('Expected the edit to be held');
        // Wrapped: a returned promise would keep the transaction open until the edit it
        // holds answers.
        return { editing: editing.response };
      });
      // The deleted label fails the insert after the label check passed; no status of its
      // own is mapped for that race.
      expect((await editing).status).toBe(500);

      expect((await edit.get()).data!.labelIds).toEqual([kept.id]);
    });

    it('waits for a label before it deletes the old set', async () => {
      const { asOwner, columnId } = await setupProject();
      const { held, kept } = await threeLabels(asOwner);
      const created = (await createIssue(asOwner, columnId, { labelIds: [kept.id] })).data!;
      const edit = asOwner.issues({ issueId: created.id });

      const { editing, unlocked } = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM label WHERE id = ${held.id} FOR UPDATE`);
        const editing = send(() => edit.patch({ labelIds: [kept.id, held.id] }));
        if ((await blockedBy(tx, null, () => editing.done)) === null)
          throw new Error('Expected the edit to be held');
        // A label delete cascades into these rows: the held edit must not have them yet.
        const rows = await tx.execute(
          sql`SELECT 1 FROM issue_label WHERE issue_id = ${created.id} FOR UPDATE SKIP LOCKED`,
        );
        return { editing: editing.response, unlocked: rows.length };
      });
      expect(unlocked).toBe(1);
      expect((await editing).status).toBe(200);

      expect((await edit.get()).data!.labelIds.sort()).toEqual([kept.id, held.id].sort());
    });

    it('does not deadlock with a write that changed the board before it adds to the issue', async () => {
      const { asOwner, columnId } = await setupProject();
      const { other } = await threeLabels(asOwner);
      const first = (await createIssue(asOwner, columnId)).data!;
      const second = (await createIssue(asOwner, columnId)).data!;

      const { editing } = await db.transaction(async (tx) => {
        await tx.execute(sql`UPDATE issue SET updated_at = now() WHERE id = ${first.id}`);
        const editing = send(() =>
          asOwner.issues({ issueId: second.id }).patch({ labelIds: [other.id] }),
        );
        if ((await blockedBy(tx, null, () => editing.done)) === null)
          throw new Error('Expected the edit to be held');
        // The lock the foreign key takes when a row is added to the issue.
        await tx.execute(sql`SELECT id FROM issue WHERE id = ${second.id} FOR KEY SHARE`);
        return { editing: editing.response };
      });
      expect((await editing).status).toBe(200);
    });

    it('keeps a label edit made while a bulk add waits', async () => {
      const { asOwner, columnId } = await setupProject();
      const { held, kept, other } = await threeLabels(asOwner);
      const created = (await createIssue(asOwner, columnId, { labelIds: [kept.id] })).data!;
      const edit = asOwner.issues({ issueId: created.id });

      const requests = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM label WHERE id = ${held.id} FOR UPDATE`);
        const adding = asOwner
          .projects({ projectKey: 'MKT' })
          .issues.bulk.labels.post({ ids: [created.id], add: [held.id] });
        const pid = await blockedBy(tx, null);
        if (pid === null) throw new Error('Expected the bulk add to be held');
        const editing = send(() => edit.patch({ labelIds: [other.id] }));
        await blockedBy(tx, pid, () => editing.done);
        return { adding, editing: editing.response };
      });
      const [added, edited] = await Promise.all([requests.adding, requests.editing]);
      expect(added.status).toBe(200);
      expect(edited.status).toBe(200);

      expect((await edit.get()).data!.labelIds).toEqual([other.id]);
    });

    it('adds to the labels an edit changed while a bulk add waited', async () => {
      const { asOwner, columnId } = await setupProject();
      const { held, kept, other } = await threeLabels(asOwner);
      const created = (await createIssue(asOwner, columnId, { labelIds: [kept.id] })).data!;

      // The labels change in the test transaction: a request sent now would wait for the
      // issue lock as well.
      const { adding } = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM issue WHERE id = ${created.id} FOR UPDATE`);
        await tx.execute(sql`DELETE FROM issue_label WHERE issue_id = ${created.id}`);
        await tx.execute(
          sql`INSERT INTO issue_label (issue_id, label_id) VALUES (${created.id}, ${other.id})`,
        );
        const adding = asOwner
          .projects({ projectKey: 'MKT' })
          .issues.bulk.labels.post({ ids: [created.id], add: [held.id] });
        if ((await blockedBy(tx, null)) === null)
          throw new Error('Expected the bulk add to be held');
        return { adding };
      });
      const added = await adding;
      expect(added.status).toBe(200);
      expect(added.data).toMatchObject({ updated: 1 });

      const labelIds = (await asOwner.issues({ issueId: created.id }).get()).data!.labelIds;
      expect(labelIds.sort()).toEqual([held.id, other.id].sort());
    });
  });

  describe('access', () => {
    it('denies a non-member on every issue route', async () => {
      const { asOwner, columnId } = await setupProject();
      const issue = (await createIssue(asOwner, columnId)).data!;
      const outsider = authedApi((await signUpTestUser()).cookie);

      // Guard-thrown 403 is not in Treaty's inferred error-status union, so assert
      // the top-level HTTP status rather than error.status.
      expect(
        (await outsider.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'X' }))
          .status,
      ).toBe(403);
      expect((await outsider.issues({ issueId: issue.id }).get()).status).toBe(403);
      expect((await outsider.issues({ issueId: issue.id }).patch({ title: 'X' })).status).toBe(403);
      expect((await outsider.issues({ issueId: issue.id }).delete()).status).toBe(403);
    });
  });
});
