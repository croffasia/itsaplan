import { describe, it, expect, beforeEach } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// An initiative groups issues of the projects of its workspace and is led by a team: one
// created in a project by that project's team. Issues link to one through
// issue.initiativeId. status is a fixed lifecycle enum; progress and health are
// derived from the linked issues' states and are not stored. The activity feed
// merges the initiative's own events with the activity of its linked issues.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columns = view.data!.columns;
  const columnId = columns[0].id;
  const doneColumnId = columns.find((c) => c.stateType === 'completed')!.id;
  return { owner, asOwner, columnId, doneColumnId };
}

const initiatives = (api: Api) => api.projects({ projectKey: 'MKT' }).initiatives;

function createInitiative(api: Api, body: { title: string } & Record<string, unknown>) {
  return initiatives(api).post(body);
}

describe('initiatives', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('create', () => {
    it('creates an initiative with defaults and lists it', async () => {
      const { asOwner } = await setup();
      const created = await createInitiative(asOwner, { title: 'Q3 Launch' });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        title: 'Q3 Launch',
        status: 'planned',
        ownerUserId: null,
        priority: null,
        progress: { completed: 0, total: 0, canceled: 0 },
        health: null,
      });
      expect(typeof created.data?.id).toBe('number');

      const list = await initiatives(asOwner).get();
      expect(list.data!.items.map((i) => i.title)).toEqual(['Q3 Launch']);
      expect(list.data!.total).toBe(1);
    });

    it('stores the provided fields and labels', async () => {
      const { asOwner } = await setup();
      const label = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'growth' }))
        .data!;
      const created = await createInitiative(asOwner, {
        title: 'Growth',
        status: 'active',
        priority: 'high',
        targetDate: '2026-09-01',
        labelIds: [label.id],
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        status: 'active',
        priority: 'high',
        labelIds: [label.id],
      });
      // Eden Treaty revives the ISO date string into a Date; assert the value.
      expect(new Date(created.data!.targetDate as unknown as string).toISOString()).toStartWith(
        '2026-09-01',
      );
    });

    it('rejects an empty title', async () => {
      const { asOwner } = await setup();
      const res = await createInitiative(asOwner, { title: '' });
      expect(res.status).toBe(400);
    });

    it('rejects an invalid status', async () => {
      const { asOwner } = await setup();
      const res = await createInitiative(asOwner, { title: 'X', status: 'shipping' });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown priority on create and on update', async () => {
      const { asOwner } = await setup();
      const res = await createInitiative(asOwner, { title: 'X', priority: 'Urgent' });
      expect(res.status).toBe(400);
      const { id } = (await createInitiative(asOwner, { title: 'X' })).data!;
      const patched = await asOwner
        .initiatives({ initiativeId: id })
        .patch({ priority: 'critical' as never });
      expect(patched.status).toBe(400);
    });

    it('rejects a target date before the start date on create', async () => {
      const { asOwner } = await setup();
      const res = await createInitiative(asOwner, {
        title: 'Q3',
        startDate: '2026-09-08',
        targetDate: '2026-08-30',
      });
      expect(res.status).toBe(400);
    });

    it('allows a target date equal to the start date', async () => {
      const { asOwner } = await setup();
      const res = await createInitiative(asOwner, {
        title: 'Q3',
        startDate: '2026-09-08',
        targetDate: '2026-09-08',
      });
      expect(res.status).toBe(201);
    });

    it('rejects an owner outside the workspace and a label of another team', async () => {
      const { asOwner, owner } = await setup();
      const outsider = await signUpTestUser({ name: 'Outsider' });
      const design = (
        await asOwner.teams.post({
          name: 'Design',
          slug: 'design',
          workspaceId: owner.workspaceId!,
        })
      ).data!;
      await asOwner.teams({ teamId: design.id }).projects.post({ key: 'DES', name: 'Design' });
      const foreignLabel = (
        await asOwner.projects({ projectKey: 'DES' }).labels.post({ name: 'design' })
      ).data!;

      const badOwner = await createInitiative(asOwner, {
        title: 'Bad owner',
        ownerUserId: outsider.userId,
      });
      const badLabel = await createInitiative(asOwner, {
        title: 'Bad label',
        labelIds: [foreignLabel.id],
      });

      expect(badOwner.status).toBe(400);
      expect(badLabel.status).toBe(400);
      expect((await initiatives(asOwner).get()).data!.items).toHaveLength(0);
    });
  });

  it('rejects a new deactivated owner and preserves an existing one until reassigned', async () => {
    const { asOwner, owner } = await setup();
    await addProjectMember(asOwner, 'MKT');
    const { assignees } = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
    const departing = assignees.find((a) => a.userId !== owner.userId)!.userId;
    const held = await createInitiative(asOwner, { title: 'Held', ownerUserId: departing });
    const unowned = await createInitiative(asOwner, { title: 'Unowned' });
    expect(held.status).toBe(201);
    expect(held.data!.ownerUserId).toBe(departing);
    expect((await asOwner.god.users({ userId: departing }).deactivate.post()).status).toBe(200);

    const rejected = await createInitiative(asOwner, { title: 'Rejected', ownerUserId: departing });
    expect(rejected.status).toBe(400);
    expect(
      (
        await asOwner
          .initiatives({ initiativeId: unowned.data!.id })
          .patch({ ownerUserId: departing })
      ).status,
    ).toBe(400);

    const item = asOwner.initiatives({ initiativeId: held.data!.id });
    const kept = await item.patch({ title: 'Still held', ownerUserId: departing });
    expect(kept.status).toBe(200);
    expect(kept.data!.ownerUserId).toBe(departing);
    const reassigned = await item.patch({ ownerUserId: owner.userId });
    expect(reassigned.status).toBe(200);
    expect(reassigned.data!.ownerUserId).toBe(owner.userId);
    const cleared = await item.patch({ ownerUserId: null });
    expect(cleared.status).toBe(200);
    expect(cleared.data!.ownerUserId).toBeNull();
  });

  describe('list filter', () => {
    it('filters by a comma-separated status set', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'A', status: 'active' });
      await createInitiative(asOwner, { title: 'P', status: 'planned' });
      await createInitiative(asOwner, { title: 'Pr', status: 'proposed' });

      const active = await initiatives(asOwner).get({ query: { status: 'active' } });
      expect(active.data!.items.map((i) => i.title)).toEqual(['A']);

      const planned = await initiatives(asOwner).get({ query: { status: 'proposed,planned' } });
      expect(planned.data!.items.map((i) => i.title).sort()).toEqual(['P', 'Pr']);
    });

    it('matches the title case-insensitively with search', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'Growth loops' });
      await createInitiative(asOwner, { title: 'Retention' });

      const res = await initiatives(asOwner).get({ query: { search: 'GROWTH' } });
      expect(res.data!.items.map((i) => i.title)).toEqual(['Growth loops']);
      expect(res.data!.total).toBe(1);
    });
  });

  describe('list sort and paging', () => {
    it('sorts by title and reverses with dir', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'B' });
      await createInitiative(asOwner, { title: 'A' });
      await createInitiative(asOwner, { title: 'C' });

      const asc = await initiatives(asOwner).get({ query: { sort: 'title' } });
      expect(asc.data!.items.map((i) => i.title)).toEqual(['A', 'B', 'C']);

      const desc = await initiatives(asOwner).get({ query: { sort: 'title', dir: 'desc' } });
      expect(desc.data!.items.map((i) => i.title)).toEqual(['C', 'B', 'A']);
    });

    it('sorts by priority severity, unset last', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'none' });
      await createInitiative(asOwner, { title: 'low', priority: 'low' });
      await createInitiative(asOwner, { title: 'urgent', priority: 'urgent' });

      const res = await initiatives(asOwner).get({ query: { sort: 'priority' } });
      expect(res.data!.items.map((i) => i.title)).toEqual(['urgent', 'low', 'none']);
    });

    it('pages with page and pageSize and reports the full total', async () => {
      const { asOwner } = await setup();
      for (const title of ['A', 'B', 'C']) await createInitiative(asOwner, { title });

      const first = await initiatives(asOwner).get({
        query: { sort: 'title', page: 1, pageSize: 2 },
      });
      expect(first.data!.items.map((i) => i.title)).toEqual(['A', 'B']);
      expect(first.data!.total).toBe(3);

      const second = await initiatives(asOwner).get({
        query: { sort: 'title', page: 2, pageSize: 2 },
      });
      expect(second.data!.items.map((i) => i.title)).toEqual(['C']);
      expect(second.data!.total).toBe(3);
    });
  });

  describe('get', () => {
    it('returns an initiative by id', async () => {
      const { asOwner } = await setup();
      const created = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const got = await asOwner.initiatives({ initiativeId: created.id }).get();
      expect(got.status).toBe(200);
      expect(got.data).toMatchObject({ id: created.id, title: 'Q3' });
    });

    it('rejects a target date patched before the stored start date', async () => {
      const { asOwner } = await setup();
      const created = (await createInitiative(asOwner, { title: 'Q3', startDate: '2026-09-08' }))
        .data!;
      const res = await asOwner
        .initiatives({ initiativeId: created.id })
        .patch({ targetDate: '2026-08-30' });
      expect(res.status).toBe(400);
    });

    it('rejects a start date patched after the stored target date', async () => {
      const { asOwner } = await setup();
      const created = (await createInitiative(asOwner, { title: 'Q3', targetDate: '2026-08-30' }))
        .data!;
      const res = await asOwner
        .initiatives({ initiativeId: created.id })
        .patch({ startDate: '2026-09-08' });
      expect(res.status).toBe(400);
    });

    it('returns 404 for a missing initiative', async () => {
      const { asOwner } = await setup();
      const res = await asOwner.initiatives({ initiativeId: 999999 }).get();
      expect(res.status).toBe(404);
    });
  });

  describe('update', () => {
    it('updates fields and labels', async () => {
      const { asOwner } = await setup();
      const created = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const label = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'growth' }))
        .data!;

      const patched = await asOwner.initiatives({ initiativeId: created.id }).patch({
        title: 'Q3 Launch',
        status: 'active',
        labelIds: [label.id],
      });
      expect(patched.status).toBe(200);
      expect(patched.data).toMatchObject({
        title: 'Q3 Launch',
        status: 'active',
        labelIds: [label.id],
      });
    });

    it('returns 404 for a missing initiative', async () => {
      const { asOwner } = await setup();
      const res = await asOwner.initiatives({ initiativeId: 999999 }).patch({ title: 'x' });
      expect(res.status).toBe(404);
    });
  });

  describe('delete', () => {
    it('deletes the initiative but keeps its linked issues (unlinked)', async () => {
      const { asOwner, columnId } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Task', initiativeId: initiative.id })
      ).data!;

      const del = await asOwner.initiatives({ initiativeId: initiative.id }).delete();
      expect(del.status).toBe(204);

      const gone = await asOwner.initiatives({ initiativeId: initiative.id }).get();
      expect(gone.status).toBe(404);

      // The issue survives, with its initiative link cleared.
      const survivor = await asOwner.issues({ issueId: issue.id }).get();
      expect(survivor.status).toBe(200);
      expect(survivor.data?.initiative).toBeNull();
    });
  });

  describe('linked issues, progress and health', () => {
    it('counts linked issues and reflects completion in progress', async () => {
      const { asOwner, columnId, doneColumnId } = await setup();
      const initiative = (
        await createInitiative(asOwner, { title: 'Q3', targetDate: '2026-09-01' })
      ).data!;
      const scope = asOwner.projects({ projectKey: 'MKT' }).issues;
      const a = (await scope.post({ columnId, title: 'A', initiativeId: initiative.id })).data!;
      await scope.post({ columnId, title: 'B', initiativeId: initiative.id });

      let got = await asOwner.initiatives({ initiativeId: initiative.id }).get();
      expect(got.data?.progress).toMatchObject({ completed: 0, total: 2 });

      // Move one issue to the completed column.
      await asOwner.issues({ issueId: a.id }).patch({ columnId: doneColumnId });
      got = await asOwner.initiatives({ initiativeId: initiative.id }).get();
      expect(got.data?.progress).toMatchObject({ completed: 1, total: 2 });
      expect(typeof got.data?.health).toBe('string');
    });

    it('leaves out an issue archived unfinished and keeps an archived finished one', async () => {
      const { asOwner, columnId, doneColumnId } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const scope = asOwner.projects({ projectKey: 'MKT' }).issues;
      await scope.post({ columnId, title: 'A', initiativeId: initiative.id });
      const open = (await scope.post({ columnId, title: 'B', initiativeId: initiative.id })).data!;
      const done = (
        await scope.post({ columnId: doneColumnId, title: 'C', initiativeId: initiative.id })
      ).data!;
      await asOwner.issues({ issueId: open.id }).archive.post();
      await asOwner.issues({ issueId: done.id }).archive.post();

      const got = await asOwner.initiatives({ initiativeId: initiative.id }).get();
      expect(got.data?.progress).toMatchObject({ completed: 1, total: 2, canceled: 0 });
    });

    it('links and unlinks an issue through update_issue', async () => {
      const { asOwner, columnId } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;

      await asOwner.issues({ issueId: issue.id }).patch({ initiativeId: initiative.id });
      let got = await asOwner.initiatives({ initiativeId: initiative.id }).get();
      expect(got.data?.progress.total).toBe(1);

      await asOwner.issues({ issueId: issue.id }).patch({ initiativeId: null });
      got = await asOwner.initiatives({ initiativeId: initiative.id }).get();
      expect(got.data?.progress.total).toBe(0);
    });

    it('links an issue to an initiative made in another project of the workspace', async () => {
      const { asOwner, columnId } = await setup();
      await createProject(asOwner, { key: 'OPS', name: 'Operations' });
      const otherInitiative = (
        await asOwner.projects({ projectKey: 'OPS' }).initiatives.post({ title: 'Other' })
      ).data!;
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;

      const res = await asOwner
        .issues({ issueId: issue.id })
        .patch({ initiativeId: otherInitiative.id });
      expect(res.status).toBe(200);
    });

    it('rejects linking an issue to an initiative of another workspace', async () => {
      const { asOwner, columnId } = await setup();
      const stranger = authedApi((await signUpTestUser()).cookie);
      await createProject(stranger, { key: 'ZED', name: 'Zed' });
      const foreign = (
        await stranger.projects({ projectKey: 'ZED' }).initiatives.post({ title: 'Foreign' })
      ).data!;
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;

      const res = await asOwner.issues({ issueId: issue.id }).patch({ initiativeId: foreign.id });
      expect(res.status).toBe(400);
    });
  });

  describe('feed', () => {
    it("records the initiative's own events and its linked issues' activity", async () => {
      const { asOwner, columnId } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      await asOwner.initiatives({ initiativeId: initiative.id }).patch({ status: 'active' });

      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Task', initiativeId: initiative.id })
      ).data!;
      await asOwner.issues({ issueId: issue.id }).patch({ title: 'Renamed' });

      const feed = await asOwner.initiatives({ initiativeId: initiative.id }).feed.get();
      expect(feed.status).toBe(200);
      const actions = feed.data!.items.map((i) => i.action);
      // Initiative-level events (created, status change) and issue activity are merged.
      expect(actions).toContain('created');
      expect(actions).toContain('status');
      expect(actions).toContain('title');
      // Issue rows carry the source 'issue' and an identifier; initiative rows do not.
      const issueRow = feed.data!.items.find((i) => i.action === 'title');
      expect(issueRow?.source).toBe('issue');
      expect(issueRow?.issueId).toBe(issue.id);
      expect(issueRow?.issueIdentifier).toMatch(/^MKT-\d+$/);
    });

    it('refuses a limit that is not a number', async () => {
      const { asOwner } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const feed = asOwner.initiatives({ initiativeId: initiative.id }).feed;

      const res = await feed.get({ query: { limit: 'abc' as unknown as number } });
      expect(res.status).toBe(400);
    });

    it('serves the first page for a cursor that is not a nextCursor', async () => {
      const { asOwner } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      await asOwner.initiatives({ initiativeId: initiative.id }).patch({ status: 'active' });
      const feed = asOwner.initiatives({ initiativeId: initiative.id }).feed;

      const first = await feed.get({ query: { limit: 1 } });
      expect(first.data!.items).toHaveLength(1);
      expect(first.data!.nextCursor).not.toBeNull();
      for (const cursor of ['5', '"x"', '[]', '{"ts":"x"}', 'not json']) {
        const res = await feed.get({ query: { limit: 1, cursor } });
        expect({ cursor, status: res.status }).toEqual({ cursor, status: 200 });
        expect(res.data!.items.map((i) => i.id)).toEqual(first.data!.items.map((i) => i.id));
      }

      const second = await feed.get({
        query: { limit: 1, cursor: JSON.stringify(first.data!.nextCursor) },
      });
      expect(second.status).toBe(200);
      expect(second.data!.items).toHaveLength(1);
      expect(second.data!.items[0]!.id).not.toBe(first.data!.items[0]!.id);

      for (const id of [0, 1.5, 2_147_483_648]) {
        const cursor = JSON.stringify({ ...first.data!.nextCursor!, id });
        const res = await feed.get({ query: { limit: 1, cursor } });
        expect({ id, status: res.status }).toEqual({ id, status: 200 });
        expect(res.data!.items.map((i) => i.id)).toEqual(first.data!.items.map((i) => i.id));
      }
    });
  });

  describe('options', () => {
    it('lists the linkable initiatives, filtered by the search', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'Q3 Launch' });
      await createInitiative(asOwner, { title: 'Billing rework' });
      await createInitiative(asOwner, { title: 'Old plan', status: 'completed' });

      const all = await initiatives(asOwner).options.get();
      expect(all.status).toBe(200);
      expect(all.data!.map((o) => o.title).sort()).toEqual(['Billing rework', 'Q3 Launch']);
      expect(all.data![0]).toMatchObject({ status: expect.any(String) });

      const search = await initiatives(asOwner).options.get({ query: { search: 'bill' } });
      expect(search.data!.map((o) => o.title)).toEqual(['Billing rework']);
    });

    it('keeps the initiative an issue already links to, closed or off the search', async () => {
      const { asOwner } = await setup();
      const closed = (await createInitiative(asOwner, { title: 'Old plan', status: 'completed' }))
        .data!;

      const res = await initiatives(asOwner).options.get({
        query: { search: 'nothing matches', include: String(closed.id) },
      });
      expect(res.data!.map((o) => o.id)).toEqual([closed.id]);
    });

    it('puts the included initiative first, so the row cap cannot drop it', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'Q3 Launch' });
      const closed = (await createInitiative(asOwner, { title: 'Old plan', status: 'completed' }))
        .data!;

      const res = await initiatives(asOwner).options.get({ query: { include: String(closed.id) } });
      expect(res.data![0]!.id).toBe(closed.id);
    });

    it('reads under work items, so a role without initiative access can link an issue', async () => {
      const { asOwner } = await setup();
      await createInitiative(asOwner, { title: 'Q3 Launch' });
      const role = await createRole(asOwner, 'MKT', {
        name: 'Issues only',
        permissions: { work_items: { read: true } },
      });
      const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);

      const options = await initiatives(asMember).options.get();
      expect(options.status).toBe(200);
      expect(options.data).toHaveLength(1);

      // The initiative pages stay behind the initiatives resource.
      expect((await initiatives(asMember).get()).status).toBe(403);
    });

    it('denies a role without work item access', async () => {
      const { asOwner } = await setup();
      const role = await createRole(asOwner, 'MKT', { name: 'Nothing', permissions: {} });
      const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
      expect((await initiatives(asMember).options.get()).status).toBe(403);
    });
  });

  describe('favorites', () => {
    // The initiatives among the caller's favorites in the workspace, by id.
    const favoriteInitiatives = async (api: Api, workspaceId: number) =>
      (await api.workspaces({ workspaceId }).favorites.get()).data!.flatMap((entry) =>
        entry.type === 'favorite' && entry.target.kind === 'initiative' ? [entry.target.id] : [],
      );

    it('marks an initiative favorite for the caller and clears it again', async () => {
      const { owner, asOwner } = await setup();
      const workspaceId = owner.workspaceId!;
      const created = (await createInitiative(asOwner, { title: 'Q3 Launch' })).data!;
      expect(created.favorite).toBe(false);
      expect(await favoriteInitiatives(asOwner, workspaceId)).toEqual([]);

      const added = await asOwner.initiatives({ initiativeId: created.id }).favorite.put();
      expect(added.status).toBe(204);

      const detail = await asOwner.initiatives({ initiativeId: created.id }).get();
      expect(detail.data).toMatchObject({ id: created.id, favorite: true });

      const list = await initiatives(asOwner).get();
      expect(list.data!.items).toMatchObject([{ id: created.id, favorite: true }]);

      expect(await favoriteInitiatives(asOwner, workspaceId)).toEqual([created.id]);

      const patched = await asOwner
        .initiatives({ initiativeId: created.id })
        .patch({ title: 'Q3 Launch v2' });
      expect(patched.data).toMatchObject({ id: created.id, title: 'Q3 Launch v2', favorite: true });

      const removed = await asOwner.initiatives({ initiativeId: created.id }).favorite.delete();
      expect(removed.status).toBe(204);
      expect((await asOwner.initiatives({ initiativeId: created.id }).get()).data).toMatchObject({
        id: created.id,
        favorite: false,
      });
      expect(await favoriteInitiatives(asOwner, workspaceId)).toEqual([]);
    });

    it('is idempotent when favoriting twice or unfavoriting a non-favorite', async () => {
      const { owner, asOwner } = await setup();
      const { id } = (await createInitiative(asOwner, { title: 'Q3' })).data!;

      expect((await asOwner.initiatives({ initiativeId: id }).favorite.delete()).status).toBe(204);
      expect((await asOwner.initiatives({ initiativeId: id }).favorite.put()).status).toBe(204);
      expect((await asOwner.initiatives({ initiativeId: id }).favorite.put()).status).toBe(204);
      expect(await favoriteInitiatives(asOwner, owner.workspaceId!)).toEqual([id]);
    });

    it('is personal to the caller and allowed with initiatives:read only', async () => {
      const { owner, asOwner } = await setup();
      const workspaceId = owner.workspaceId!;
      const first = (await createInitiative(asOwner, { title: 'First' })).data!;
      const second = (await createInitiative(asOwner, { title: 'Second' })).data!;

      const readRole = await createRole(asOwner, 'MKT', {
        name: 'Initiatives reader',
        permissions: { initiatives: { read: true } },
      });
      const asReader = await addProjectMember(asOwner, 'MKT', readRole.data!.id);

      await asOwner.initiatives({ initiativeId: first.id }).favorite.put();
      expect((await asReader.initiatives({ initiativeId: second.id }).favorite.put()).status).toBe(
        204,
      );

      expect(await favoriteInitiatives(asOwner, workspaceId)).toEqual([first.id]);
      expect(await favoriteInitiatives(asReader, workspaceId)).toEqual([second.id]);
      expect((await asReader.initiatives({ initiativeId: first.id }).get()).data?.favorite).toBe(
        false,
      );
      expect((await asReader.initiatives({ initiativeId: second.id }).get()).data?.favorite).toBe(
        true,
      );
    });

    it('returns 404 for a missing initiative and for one the caller does not see', async () => {
      const { asOwner } = await setup();
      const { id } = (await createInitiative(asOwner, { title: 'Q3' })).data!;

      expect((await asOwner.initiatives({ initiativeId: 999999 }).favorite.put()).status).toBe(404);
      expect((await asOwner.initiatives({ initiativeId: 999999 }).favorite.delete()).status).toBe(
        404,
      );

      const noAccessRole = await createRole(asOwner, 'MKT', { name: 'None', permissions: {} });
      const asNoAccess = await addProjectMember(asOwner, 'MKT', noAccessRole.data!.id);
      expect((await asNoAccess.initiatives({ initiativeId: id }).favorite.put()).status).toBe(404);
      expect((await asNoAccess.initiatives({ initiativeId: id }).favorite.delete()).status).toBe(
        404,
      );

      const outsider = authedApi((await signUpTestUser()).cookie);
      expect((await outsider.initiatives({ initiativeId: id }).favorite.put()).status).toBe(404);
      expect((await outsider.initiatives({ initiativeId: id }).favorite.delete()).status).toBe(404);
    });
  });

  describe('access', () => {
    it('returns 404 for an unknown project', async () => {
      const { asOwner } = await setup();
      const res = await asOwner.projects({ projectKey: 'NOPE' }).initiatives.post({ title: 'x' });
      expect(res.status).toBe(404);
    });

    it('denies a non-member on the initiative routes', async () => {
      const { asOwner } = await setup();
      const initiative = (await createInitiative(asOwner, { title: 'Q3' })).data!;
      const outsider = authedApi((await signUpTestUser()).cookie);

      expect(
        (await outsider.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'x' })).status,
      ).toBe(403);
      expect((await outsider.projects({ projectKey: 'MKT' }).initiatives.get()).status).toBe(403);
      expect((await outsider.initiatives({ initiativeId: initiative.id }).get()).status).toBe(404);
      expect(
        (await outsider.initiatives({ initiativeId: initiative.id }).patch({ title: 'x' })).status,
      ).toBe(404);
      expect((await outsider.initiatives({ initiativeId: initiative.id }).delete()).status).toBe(
        404,
      );
    });
  });
});
