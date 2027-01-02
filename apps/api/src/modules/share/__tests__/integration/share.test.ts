import { describe, it, expect, beforeEach } from 'bun:test';
import { api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { countConversions } from '#tests/helpers/conversions';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';
import {
  db,
  issue as issueTable,
  issueActivity,
  projectDocument,
  projectDocumentRevision,
  projectView,
} from '@repo/db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { sweepExpiredShares } from '#modules/share/service';

// Public read-only sharing. Enabling sharing on an issue, a saved view or a document sets an
// unguessable token; the /share/* GET routes then return a self-contained bundle
// (project scaffold + entity) with no session. Revoking clears the token, so the
// link stops working. The enable/revoke routes are gated by the same permission as
// editing the entity (work_items edit / views edit).

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const board = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columnId = board.data!.columns[0].id;
  const issue = await asOwner
    .projects({ projectKey: 'MKT' })
    .issues.post({ columnId, title: 'Shared thing' });
  return { asOwner, ownerId: owner.userId, issueId: issue.data!.id, columnId };
}

describe('share', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('sharing switches', () => {
    // A link of each kind, read with no session, and the calls that make or change one.
    async function links() {
      const { asOwner, issueId } = await setup();
      const project = asOwner.projects({ projectKey: 'MKT' });
      const view = (await project.views.post({ name: 'Board', filters: {} })).data!;
      const doc = (await project.documents.post({ title: 'Notes', content: 'See MKT-1.' })).data!;
      const issueToken = (await asOwner.issues({ issueId }).share.post()).data!.token;
      const viewToken = (await asOwner.views({ viewId: view.id }).share.post()).data!.token;
      const documentToken = (await asOwner.documents({ documentId: doc.id }).share.post()).data!
        .token;
      return {
        asOwner,
        issueId,
        project,
        documentId: doc.id,
        workspaceId: (await asOwner.workspaces.get()).data![0].id,
        reads: async () => [
          (await api.share.issue({ token: issueToken }).get()).status,
          (await api.share.view({ token: viewToken }).get()).status,
          (await api.share.view({ token: viewToken }).issues({ issueId }).get()).status,
          (await api.share.view({ token: viewToken })['calendar.ics'].get()).status,
          (await api.share.document({ token: documentToken }).get()).status,
        ],
        enables: async () => [
          (await asOwner.issues({ issueId }).share.post()).status,
          (await asOwner.views({ viewId: view.id }).share.post()).status,
          (await asOwner.documents({ documentId: doc.id }).share.post()).status,
        ],
      };
    }
    const OPEN = [200, 200, 200, 200, 200];
    const CLOSED = [404, 404, 404, 404, 404];

    it('closes every link while the instance has sharing off, and opens the same links again', async () => {
      const { asOwner, project, reads, enables } = await links();
      expect(await reads()).toEqual(OPEN);

      await asOwner.god['sharing-settings'].put({ enabled: false });
      expect(await reads()).toEqual(CLOSED);
      expect(await enables()).toEqual([403, 403, 403]);
      expect((await project.get()).data!.sharingEnabled).toBe(false);

      await asOwner.god['sharing-settings'].put({ enabled: true });
      expect(await reads()).toEqual(OPEN);
      expect((await project.get()).data!.sharingEnabled).toBe(true);
    });

    it('leaves the instance switch to god', async () => {
      await signUpTestUser();
      const { asOwner } = await setup();
      const settings = asOwner.god['sharing-settings'];
      expect((await settings.get()).status).toBe(403);
      expect((await settings.put({ enabled: false })).status).toBe(403);
    });

    it('takes only a boolean for the instance switch', async () => {
      const { asOwner } = await setup();
      const settings = asOwner.god['sharing-settings'];
      const enabled = 'nonsense' as unknown as boolean;
      expect((await settings.put({ enabled })).status).toBe(400);
      expect((await settings.get()).data).toEqual({ enabled: true });
    });

    it('closes the links of a workspace with sharing off', async () => {
      const { asOwner, workspaceId, reads, enables } = await links();
      await asOwner.workspaces({ workspaceId }).patch({ sharingEnabled: false });
      expect(await reads()).toEqual(CLOSED);
      expect(await enables()).toEqual([403, 403, 403]);

      await asOwner.workspaces({ workspaceId }).patch({ sharingEnabled: true });
      expect(await reads()).toEqual(OPEN);
    });

    it('keeps the links of the chosen teams only', async () => {
      const { asOwner, project, workspaceId, reads, enables } = await links();
      const { teamId } = (await project.get()).data!.project;
      await asOwner.workspaces({ workspaceId }).patch({ sharingTeamsOnly: true });
      expect(await reads()).toEqual(CLOSED);
      expect(await enables()).toEqual([403, 403, 403]);

      await asOwner.workspaces({ workspaceId }).patch({ sharingTeamIds: [teamId] });
      expect(await reads()).toEqual(OPEN);
      expect(await enables()).toEqual([200, 200, 200]);

      await asOwner.workspaces({ workspaceId }).patch({ sharingTeamIds: [] });
      expect(await reads()).toEqual(CLOSED);
    });

    it('still revokes a closed link and lists it', async () => {
      const { asOwner, issueId, project, reads } = await links();
      await asOwner.god['sharing-settings'].put({ enabled: false });
      expect((await project.shares.get()).data!.issues.map((row) => row.id)).toEqual([issueId]);
      expect((await asOwner.issues({ issueId }).share.delete()).status).toBe(204);

      await asOwner.god['sharing-settings'].put({ enabled: true });
      expect(await reads()).toEqual([404, 200, 200, 200, 200]);
    });

    it('keeps the issues of a closed document link out of the issue dialog', async () => {
      const { asOwner, issueId, documentId } = await links();
      await asOwner.documents({ documentId }).share.post({ includeIssues: true });
      expect((await asOwner.issues({ issueId }).share.documents.get()).data).toHaveLength(1);

      await asOwner.god['sharing-settings'].put({ enabled: false });
      expect((await asOwner.issues({ issueId }).share.documents.get()).data).toEqual([]);
    });
  });

  describe('issue sharing', () => {
    it('enables a link, serves the public bundle, then revokes it', async () => {
      const { asOwner, issueId } = await setup();

      const enabled = await asOwner.issues({ issueId }).share.post();
      expect(enabled.status).toBe(200);
      const token = enabled.data!.token;
      expect(typeof token).toBe('string');

      const shared = await api.share.issue({ token }).get();
      expect(shared.status).toBe(200);
      expect(shared.data.issue).toMatchObject({ id: issueId, title: 'Shared thing' });
      expect(shared.data.project.project).toMatchObject({ key: 'MKT' });
      expect(Array.isArray(shared.data.feed)).toBe(true);

      const revoked = await asOwner.issues({ issueId }).share.delete();
      expect(revoked.status).toBe(204);

      const gone = await api.share.issue({ token }).get();
      expect(gone.status).toBe(404);
    });

    it('is idempotent: enabling twice keeps the same token', async () => {
      const { asOwner, issueId } = await setup();
      const first = await asOwner.issues({ issueId }).share.post();
      const second = await asOwner.issues({ issueId }).share.post();
      expect(second.data!.token).toBe(first.data!.token);
    });

    it('strips member emails from the public scaffold', async () => {
      const { asOwner, issueId } = await setup();
      const token = (await asOwner.issues({ issueId }).share.post({ extended: true })).data!.token;
      const shared = await api.share.issue({ token }).get();
      expect(shared.data.project.assignees.length).toBeGreaterThan(0);
      for (const a of shared.data.project.assignees) {
        expect((a as Record<string, unknown>).email).toBeUndefined();
      }
    });

    // The same choice a shared board carries: a new link keeps the issue's own
    // words and hides the people, labels, custom fields and activity around it.
    it('hides the people and activity by default, and exposes them when extended', async () => {
      const { asOwner, ownerId, issueId } = await setup();
      const label = await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'urgent' });
      await asOwner
        .issues({ issueId })
        .patch({ assigneeUserId: ownerId, labelIds: [label.data!.id] });

      // A cycle that starts today, since a completed one takes no new issues.
      const start = new Date();
      const end = new Date(start.getTime() + 13 * 24 * 60 * 60 * 1000);
      const cycle = await asOwner.projects({ projectKey: 'MKT' }).cycles.post({
        name: 'Sprint 1',
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
      });
      await asOwner.issues({ issueId }).patch({ cycleId: cycle.data!.id });
      const board = await asOwner.projects({ projectKey: 'MKT' }).get();
      const columnId = board.data!.columns[0].id;
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Sub', parentId: issueId, assigneeUserId: ownerId });
      const linked = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Linked', assigneeUserId: ownerId });
      await asOwner
        .issues({ issueId })
        .links.post({ targetIssueId: linked.data!.id, kind: 'relates' });

      const token = (await asOwner.issues({ issueId }).share.post()).data!.token;
      const plain = await api.share.issue({ token }).get();
      expect(plain.data.issue).toMatchObject({
        title: 'Shared thing',
        assigneeUserId: null,
        createdByUserId: null,
        labelIds: [],
        cycle: null,
      });
      expect(plain.data.issue.subtasks).toMatchObject([{ assigneeUserId: null }]);
      expect(plain.data.issue.links).toMatchObject([{ issue: { assigneeUserId: null } }]);
      expect(plain.data.feed).toEqual([]);
      expect(plain.data.project.labels).toEqual([]);

      const same = (await asOwner.issues({ issueId }).share.post({ extended: true })).data!.token;
      expect(same).toBe(token);
      const full = await api.share.issue({ token }).get();
      expect(full.data.issue.assigneeUserId).not.toBeNull();
      expect(full.data.issue.createdByUserId).toBe(ownerId);
      expect(full.data.issue.subtasks).toMatchObject([{ assigneeUserId: ownerId }]);
      expect(full.data.issue.links).toMatchObject([{ issue: { assigneeUserId: ownerId } }]);
      expect(full.data.issue.labelIds).toHaveLength(1);
      expect(full.data.issue.cycle).toMatchObject({ name: 'Sprint 1' });
      expect(full.data.feed.length).toBeGreaterThan(0);
    });

    it('starts a re-created link without the full issue', async () => {
      const { asOwner, issueId } = await setup();
      await asOwner.issues({ issueId }).share.post({ extended: true });
      await asOwner.issues({ issueId }).share.delete();
      const token = (await asOwner.issues({ issueId }).share.post()).data!.token;
      const shared = await api.share.issue({ token }).get();
      expect(shared.data.issue.shareExtended).toBe(false);
    });

    it('leaves a live link as it stands when the request omits the choice', async () => {
      const { asOwner, issueId } = await setup();
      await asOwner.issues({ issueId }).share.post({ extended: true });
      const token = (await asOwner.issues({ issueId }).share.post()).data!.token;
      const shared = await api.share.issue({ token }).get();
      expect(shared.data.issue.shareExtended).toBe(true);
    });

    it('carries the issue relations', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const subtask = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Step one', parentId: issueId });
      const token = (await asOwner.issues({ issueId }).share.post()).data!.token;

      const shared = await api.share.issue({ token }).get();
      expect(shared.data.issue.subtasks.map((s: { id: number }) => s.id)).toEqual([
        subtask.data!.id,
      ]);
      expect(shared.data.issue.links).toEqual([]);
      expect(shared.data.issue.parent).toBeNull();
    });

    it('leaves the parent out of a link to a subtask', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const subtask = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Step one', parentId: issueId })
      ).data!;
      const token = (await asOwner.issues({ issueId: subtask.id }).share.post({ extended: true }))
        .data!.token;

      const shared = await api.share.issue({ token }).get();
      expect(shared.data.issue).toMatchObject({ parent: null, parentId: null, ancestors: [] });
      expect(shared.data.feed.some((item: { action: string }) => item.action === 'parent')).toBe(
        false,
      );
      expect(shared.data.feed.length).toBeGreaterThan(0);
    });

    it('rejects a malformed token', async () => {
      const res = await api.share.issue({ token: 'not-a-uuid' }).get();
      expect(res.status).toBe(400);
    });

    it('404s an unknown token', async () => {
      const res = await api.share.issue({ token: '00000000-0000-0000-0000-000000000000' }).get();
      expect(res.status).toBe(404);
    });

    it('denies a non-member enabling sharing', async () => {
      const { issueId } = await setup();
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider.issues({ issueId }).share.post();
      expect(res.status).toBe(403);
    });

    it('404s enabling a missing issue', async () => {
      const { asOwner } = await setup();
      const res = await asOwner.issues({ issueId: 999999 }).share.post();
      expect(res.status).toBe(404);
    });
  });

  describe('view sharing', () => {
    async function sharedView() {
      const { asOwner, issueId } = await setup();
      const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'Board' });
      const viewId = view.data!.id;
      const token = (await asOwner.views({ viewId }).share.post()).data!.token;
      return { asOwner, viewId, token, issueId };
    }

    it('serves the public view bundle with its issues', async () => {
      const { token, issueId } = await sharedView();
      const shared = await api.share.view({ token }).get();
      expect(shared.status).toBe(200);
      expect(shared.data.view).toMatchObject({ name: 'Board' });
      expect(shared.data.issues.map((i: { id: number }) => i.id)).toContain(issueId);
    });

    // A view's filters are stored as an uninspected jsonb blob, so a condition can
    // reach the server-side engine without the values every value operator reads.
    it('serves a view whose filter condition carries no values', async () => {
      const { asOwner, viewId, token, issueId } = await sharedView();
      const patched = await asOwner
        .views({ viewId })
        .patch({ filters: { conditions: [{ field: 'status', op: 'is' }] } });
      expect(patched.status).toBe(200);

      const shared = await api.share.view({ token }).get();
      expect(shared.status).toBe(200);
      expect(shared.data.issues.map((i: { id: number }) => i.id)).toContain(issueId);
    });

    it('opens an issue from a shared board under the same token', async () => {
      const { token, issueId } = await sharedView();
      const res = await api.share.view({ token }).issues({ issueId }).get();
      expect(res.status).toBe(200);
      expect(res.data.issue).toMatchObject({ id: issueId });
    });

    it('does not leak per-issue tokens through the board bundle', async () => {
      const { asOwner, token, issueId } = await sharedView();
      // Share the issue itself too; the board bundle must still hide its token.
      await asOwner.issues({ issueId }).share.post();
      const shared = await api.share.view({ token }).get();
      for (const i of shared.data.issues) {
        expect((i as { shareToken: unknown }).shareToken).toBeNull();
      }
    });

    it('excludes issues the view filter hides, and refuses to open them by id', async () => {
      const { asOwner, issueId } = await setup();
      const board = await asOwner.projects({ projectKey: 'MKT' }).get();
      const shownColumn = board.data!.columns[0].id;
      const hiddenColumn = board.data!.columns[1].id;
      // A second issue in another column, which the view's status filter excludes.
      const hidden = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: hiddenColumn, title: 'Hidden' });
      const hiddenId = hidden.data!.id;
      const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({
        name: 'Filtered',
        filters: { conditions: [{ id: 'c1', field: 'status', op: 'is', values: [shownColumn] }] },
      });
      const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

      const shared = await api.share.view({ token }).get();
      const ids = shared.data.issues.map((i: { id: number }) => i.id);
      expect(ids).toContain(issueId);
      expect(ids).not.toContain(hiddenId);

      const opened = await api.share.view({ token }).issues({ issueId: hiddenId }).get();
      expect(opened.status).toBe(404);
    });

    it.each([
      { match: 'all', shown: ['both'] },
      { match: 'any', shown: ['both', 'status', 'priority'] },
    ] as const)(
      'shows the issues that meet $match of the view conditions',
      async ({ match, shown }) => {
        const { asOwner, issueId, columnId } = await setup();
        const project = asOwner.projects({ projectKey: 'MKT' });
        const board = await project.get();
        const otherColumn = board.data!.columns[1].id;
        const issues = {
          status: issueId,
          priority: (await project.issues.post({ columnId: otherColumn, title: 'Urgent' })).data!
            .id,
          both: (await project.issues.post({ columnId, title: 'Both', priority: 'urgent' })).data!
            .id,
          neither: (await project.issues.post({ columnId: otherColumn, title: 'Neither' })).data!
            .id,
        };
        await asOwner.issues({ issueId: issues.priority }).patch({ priority: 'urgent' });
        const view = await project.views.post({
          name: 'Filtered',
          filters: {
            ...(match === 'any' && { match }),
            conditions: [
              { id: 'c1', field: 'status', op: 'is', values: [columnId] },
              { id: 'c2', field: 'priority', op: 'is', values: ['urgent'] },
            ],
          },
        });
        const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

        const shared = await api.share.view({ token }).get();
        const ids = shared.data.issues.map((i: { id: number }) => i.id);

        expect(ids.sort()).toEqual(shown.map((name) => issues[name]).sort());
      },
    );

    it('follows initiative labels through renames without publishing label IDs', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const project = asOwner.projects({ projectKey: 'MKT' });
      const label = (await project.labels.post({ name: 'Operations' })).data!;
      const january = await project.initiatives.post({ title: 'January', labelIds: [label.id] });
      const initiativeId = january.data!.id;
      await asOwner.issues({ issueId }).patch({ initiativeId });
      const unlinked = await project.issues.post({
        columnId,
        title: 'Operations',
        labelIds: [label.id],
      });
      const view = await project.views.post({
        name: 'Monthly review',
        filters: {
          conditions: [{ id: 'c1', field: 'initiativeLabels', op: 'is', values: [label.id] }],
        },
      });
      const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;
      const shared = api.share.view({ token });
      const ids = async () => (await shared.get()).data.issues.map((i: { id: number }) => i.id);
      expect(await ids()).toEqual([issueId]);
      expect((await shared.get()).data.issues[0].initiative).toBeNull();
      expect((await shared.issues({ issueId }).get()).data.issue.initiative).toBeNull();
      expect((await shared.issues({ issueId: unlinked.data!.id }).get()).status).toBe(404);

      expect((await shared.get()).data.issues[0]).not.toHaveProperty('initiativeLabelIds');
      await asOwner.views({ viewId: view.data!.id }).share.post({ extended: true });
      expect((await shared.get()).data.issues[0]).not.toHaveProperty('initiativeLabelIds');
      expect((await shared.issues({ issueId }).get()).data.issue).not.toHaveProperty(
        'initiativeLabelIds',
      );

      const march = await project.initiatives.post({ title: 'March', labelIds: [label.id] });
      const added = await project.issues.post({
        columnId,
        title: 'Review',
        initiativeId: march.data!.id,
      });
      expect(await ids()).toEqual(expect.arrayContaining([issueId, added.data!.id]));
      const renamed = await asOwner.initiatives({ initiativeId }).patch({ title: 'Archive' });
      expect(renamed.status).toBe(200);
      expect(await ids()).toEqual(expect.arrayContaining([issueId, added.data!.id]));
      await asOwner.initiatives({ initiativeId }).patch({ labelIds: [] });
      expect(await ids()).toEqual([added.data!.id]);
      expect((await shared.issues({ issueId }).get()).status).toBe(404);
    });

    it('excludes issues a cycle or initiative filter hides, by id and by status', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const project = asOwner.projects({ projectKey: 'MKT' });
      // Dates around today, so the cycle is the running one.
      const cycle = await project.cycles.post({
        name: 'Sprint 1',
        startDate: '2000-01-01',
        endDate: '2099-01-14',
      });
      const initiative = await project.initiatives.post({ title: 'Q3' });
      await asOwner
        .issues({ issueId })
        .patch({ cycleId: cycle.data!.id, initiativeId: initiative.data!.id });
      const outside = await project.issues.post({ columnId, title: 'Unplanned' });

      for (const condition of [
        { id: 'c1', field: 'cycle', op: 'is' as const, values: [cycle.data!.id] },
        { id: 'c1', field: 'initiative', op: 'is' as const, values: [initiative.data!.id] },
        { id: 'c1', field: 'cycle', op: 'is' as const, values: ['status:active'] },
        {
          id: 'c1',
          field: 'initiative',
          op: 'is' as const,
          values: [`status:${initiative.data!.status}`],
        },
      ]) {
        const view = await project.views.post({
          name: 'Filtered',
          filters: { conditions: [condition] },
        });
        const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

        const shared = await api.share.view({ token }).get();
        const ids = shared.data.issues.map((i: { id: number }) => i.id);
        expect(ids).toContain(issueId);
        expect(ids).not.toContain(outside.data!.id);
      }
    });

    it.each([
      { creator: 'owner', shown: true },
      { creator: 'nobody', shown: false },
    ] as const)('filters a shared view by creator ($creator)', async ({ creator, shown }) => {
      const { asOwner, ownerId, issueId } = await setup();
      const values = [creator === 'owner' ? ownerId : null];
      const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({
        name: 'Filtered',
        filters: { conditions: [{ id: 'c1', field: 'creator', op: 'is', values }] },
      });
      const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

      const shared = await api.share.view({ token }).get();
      const ids = shared.data.issues.map((i: { id: number }) => i.id);
      expect(ids.includes(issueId)).toBe(shown);
    });

    it('leaves relations to issues the view filter hides out of the board and the opened issue', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const board = await asOwner.projects({ projectKey: 'MKT' }).get();
      const hiddenColumn = board.data!.columns[1].id;
      const hidden = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: hiddenColumn, title: 'Hidden' });
      await asOwner
        .issues({ issueId })
        .links.post({ targetIssueId: hidden.data!.id, kind: 'blocks' });
      // A subtask the filter hides must not be counted on its parent's card either.
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: hiddenColumn, title: 'Hidden step', parentId: issueId });
      const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({
        name: 'Filtered',
        filters: { conditions: [{ id: 'c1', field: 'status', op: 'is', values: [columnId] }] },
      });
      const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

      const shared = await api.share.view({ token }).get();
      const card = shared.data.issues.find((i: { id: number }) => i.id === issueId);
      expect(card.links).toEqual([]);
      expect(card.subtaskCount).toBe(0);

      const opened = await api.share.view({ token }).issues({ issueId }).get();
      expect(opened.data.issue.links).toEqual([]);
    });

    it('keeps the view filters off the public bundle', async () => {
      const { asOwner } = await setup();
      const view = await asOwner
        .projects({ projectKey: 'MKT' })
        .views.post({ name: 'Board', filters: { conditions: [] } });
      const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

      const shared = await api.share.view({ token }).get();
      expect(shared.data.view.filters).toBeUndefined();
    });

    it('refuses to open an issue from another project via a board token', async () => {
      const { asOwner, token } = await sharedView();
      await createProject(asOwner, { key: 'OPS', name: 'Operations' });
      const opsBoard = await asOwner.projects({ projectKey: 'OPS' }).get();
      const other = await asOwner
        .projects({ projectKey: 'OPS' })
        .issues.post({ columnId: opsBoard.data!.columns[0].id, title: 'Foreign' });
      const res = await api.share.view({ token }).issues({ issueId: other.data!.id }).get();
      expect(res.status).toBe(404);
    });

    it('revokes a view link', async () => {
      const { asOwner, viewId, token } = await sharedView();
      const del = await asOwner.views({ viewId }).share.delete();
      expect(del.status).toBe(204);
      const gone = await api.share.view({ token }).get();
      expect(gone.status).toBe(404);
    });

    // A board link exposes the issues in full only when it is enabled with
    // extended: true. Without it the public payload keeps the issue's own words —
    // title, description, state, type, priority, dates — and drops the people on
    // it, its labels, its custom field values and its activity.
    describe('what a board link exposes', () => {
      async function withAssignedIssue() {
        const { asOwner, ownerId, issueId } = await setup();
        const label = await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'urgent' });
        await asOwner
          .issues({ issueId })
          .patch({ assigneeUserId: ownerId, labelIds: [label.data!.id] });
        const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'Board' });
        return { asOwner, viewId: view.data!.id, issueId };
      }

      it('hides the people, labels and activity by default', async () => {
        const { asOwner, viewId, issueId } = await withAssignedIssue();
        const token = (await asOwner.views({ viewId }).share.post()).data!.token;

        const shared = await api.share.view({ token }).get();
        expect(shared.data.view.extended).toBe(false);
        expect(shared.data.project.assignees).toEqual([]);
        expect(shared.data.project.labels).toEqual([]);
        expect(shared.data.issues[0]).toMatchObject({
          title: 'Shared thing',
          assigneeUserId: null,
          labelIds: [],
          fieldValues: [],
        });

        const opened = await api.share.view({ token }).issues({ issueId }).get();
        expect(opened.data.issue).toMatchObject({ assigneeUserId: null, labelIds: [] });
        expect(opened.data.feed).toEqual([]);
      });

      it('exposes them when the link is extended, keeping the same token', async () => {
        const { asOwner, viewId, issueId } = await withAssignedIssue();
        const first = (await asOwner.views({ viewId }).share.post()).data!.token;
        const second = (await asOwner.views({ viewId }).share.post({ extended: true })).data!.token;
        expect(second).toBe(first);

        const shared = await api.share.view({ token: second }).get();
        expect(shared.data.view.extended).toBe(true);
        expect(shared.data.issues[0].assigneeUserId).not.toBeNull();
        expect(shared.data.issues[0].labelIds).toHaveLength(1);

        const opened = await api.share.view({ token: second }).issues({ issueId }).get();
        expect(opened.data.feed.length).toBeGreaterThan(0);
      });

      it('starts a re-created link without the full issues', async () => {
        const { asOwner, viewId } = await withAssignedIssue();
        await asOwner.views({ viewId }).share.post({ extended: true });
        await asOwner.views({ viewId }).share.delete();
        const token = (await asOwner.views({ viewId }).share.post()).data!.token;
        const shared = await api.share.view({ token }).get();
        expect(shared.data.view.extended).toBe(false);
      });

      it('leaves a live link as it stands when the request omits the choice', async () => {
        const { asOwner, viewId } = await withAssignedIssue();
        await asOwner.views({ viewId }).share.post({ extended: true });
        const token = (await asOwner.views({ viewId }).share.post()).data!.token;
        const shared = await api.share.view({ token }).get();
        expect(shared.data.view.extended).toBe(true);
      });
    });

    it('carries relations and subtask counts on the board issues', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const other = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Blocker' });
      await asOwner
        .issues({ issueId })
        .links.post({ targetIssueId: other.data!.id, kind: 'blocks' });
      const subtask = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Step one', parentId: issueId });
      const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'Board' });
      const token = (await asOwner.views({ viewId: view.data!.id }).share.post()).data!.token;

      const shared = await api.share.view({ token }).get();
      const card = shared.data.issues.find((i: { id: number }) => i.id === issueId);
      expect(card.links).toHaveLength(1);
      expect(card.subtaskCount).toBe(1);

      const opened = await api.share.view({ token }).issues({ issueId }).get();
      expect(opened.data.issue.links).toHaveLength(1);
      expect(opened.data.issue.subtasks.map((s: { id: number }) => s.id)).toEqual([
        subtask.data!.id,
      ]);
      expect(opened.data.issue.parent).toBeNull();
    });

    it('denies a non-member enabling view sharing', async () => {
      const { asOwner } = await setup();
      const viewId = (await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'V' })).data!
        .id;
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider.views({ viewId }).share.post();
      expect(res.status).toBe(403);
    });
  });
  // A link can carry an expiry. Past it the link is dead everywhere: the public read
  // 404s, the issue reports itself as not shared, the sweep clears the token, and
  // enabling sharing again hands out a new link instead of reviving the old one.
  describe('link expiry', () => {
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

    async function expireIssueShare(issueId: number) {
      await db
        .update(issueTable)
        .set({ shareExpiresAt: new Date(Date.now() - 1000) })
        .where(eq(issueTable.id, issueId));
    }

    it('stores the expiry and reports it on the issue', async () => {
      const { asOwner, issueId } = await setup();
      const expiresAt = inDays(3);
      const enabled = await asOwner.issues({ issueId }).share.post({ expiresAt });
      expect(enabled.status).toBe(200);
      expect(new Date(enabled.data!.expiresAt!).getTime()).toBe(new Date(expiresAt).getTime());

      const read = await asOwner.issues({ issueId }).get();
      expect(read.data!.shareToken).toBe(enabled.data!.token);
      expect(new Date(read.data!.shareExpiresAt!).getTime()).toBe(new Date(expiresAt).getTime());

      const shared = await api.share.issue({ token: enabled.data!.token }).get();
      expect(shared.status).toBe(200);
    });

    it('keeps the expiry when another change omits it, and clears it with null', async () => {
      const { asOwner, issueId } = await setup();
      const first = await asOwner.issues({ issueId }).share.post({ expiresAt: inDays(1) });
      const flipped = await asOwner.issues({ issueId }).share.post({ extended: true });
      expect(flipped.data!.token).toBe(first.data!.token);
      expect(flipped.data!.expiresAt).toEqual(first.data!.expiresAt);

      const never = await asOwner.issues({ issueId }).share.post({ expiresAt: null });
      expect(never.data!.token).toBe(first.data!.token);
      expect(never.data!.expiresAt).toBeNull();
    });

    it('rejects an expiry in the past', async () => {
      const { asOwner, issueId } = await setup();
      const res = await asOwner
        .issues({ issueId })
        .share.post({ expiresAt: new Date(Date.now() - 60_000).toISOString() });
      expect(res.status).toBe(400);
    });

    it('stops serving an expired link and reports the issue as not shared', async () => {
      const { asOwner, issueId } = await setup();
      const { token } = (await asOwner.issues({ issueId }).share.post({ expiresAt: inDays(1) }))
        .data!;
      await expireIssueShare(issueId);

      const gone = await api.share.issue({ token }).get();
      expect(gone.status).toBe(404);

      const read = await asOwner.issues({ issueId }).get();
      expect(read.data!.shareToken).toBeNull();
      expect(read.data!.shareExtended).toBe(false);
      expect(read.data!.shareExpiresAt).toBeNull();
    });

    it('issues a new token when an expired link is shared again', async () => {
      const { asOwner, issueId } = await setup();
      const first = (
        await asOwner.issues({ issueId }).share.post({ extended: true, expiresAt: inDays(1) })
      ).data!;
      await expireIssueShare(issueId);

      const again = (await asOwner.issues({ issueId }).share.post()).data!;
      expect(again.token).not.toBe(first.token);
      expect(again.expiresAt).toBeNull();
      const read = await asOwner.issues({ issueId }).get();
      expect(read.data!.shareExtended).toBe(false);
      expect((await api.share.issue({ token: first.token }).get()).status).toBe(404);
      expect((await api.share.issue({ token: again.token }).get()).status).toBe(200);
    });

    it('the sweep clears expired tokens and leaves live ones', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const other = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Still shared' });
      const otherId = other.data!.id;
      await asOwner.issues({ issueId }).share.post({ expiresAt: inDays(1) });
      const live = (await asOwner.issues({ issueId: otherId }).share.post({ expiresAt: inDays(7) }))
        .data!;
      await expireIssueShare(issueId);

      expect(await sweepExpiredShares()).toBe(1);
      const [row] = await db.select().from(issueTable).where(eq(issueTable.id, issueId));
      expect(row.shareToken).toBeNull();
      expect(row.shareExpiresAt).toBeNull();
      expect((await api.share.issue({ token: live.token }).get()).status).toBe(200);
    });

    it('expires a shared view the same way', async () => {
      const { asOwner } = await setup();
      const view = await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'Board' });
      const viewId = view.data!.id;
      const { token } = (await asOwner.views({ viewId }).share.post({ expiresAt: inDays(3) }))
        .data!;
      expect((await api.share.view({ token }).get()).status).toBe(200);

      await db
        .update(projectView)
        .set({ shareExpiresAt: new Date(Date.now() - 1000) })
        .where(eq(projectView.id, viewId));
      expect((await api.share.view({ token }).get()).status).toBe(404);

      const views = await asOwner.projects({ projectKey: 'MKT' }).views.get();
      const listed = views.data!.find((v: { id: number }) => v.id === viewId)!;
      expect(listed.shareToken).toBeNull();

      expect(await sweepExpiredShares()).toBe(1);
    });
  });

  describe('project overview', () => {
    it('lists the live links of a project and revokes the ones the caller may edit', async () => {
      const { asOwner, issueId } = await setup();
      const project = asOwner.projects({ projectKey: 'MKT' });
      const view = (await project.views.post({ name: 'Board' })).data!;
      const doc = (await project.documents.post({ title: 'Guide', content: 'MKT-1' })).data!;
      const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
      const issueLink = (await asOwner.issues({ issueId }).share.post({ expiresAt })).data!;
      const viewLink = (await asOwner.views({ viewId: view.id }).share.post()).data!;
      const docLink = (
        await asOwner.documents({ documentId: doc.id }).share.post({ includeIssues: true })
      ).data!;

      const listed = await project.shares.get();
      expect(listed.status).toBe(200);
      expect(listed.data!.issues).toEqual([
        {
          id: issueId,
          sequence: 1,
          title: 'Shared thing',
          extended: false,
          token: issueLink.token,
          expiresAt: expect.anything(),
        },
      ]);
      expect(listed.data!.views).toEqual([
        { id: view.id, name: 'Board', extended: false, token: viewLink.token, expiresAt: null },
      ]);
      expect(listed.data!.documents).toEqual([
        {
          id: doc.id,
          title: 'Guide',
          includeChildren: false,
          includeIssues: true,
          token: docLink.token,
          expiresAt: null,
        },
      ]);
      expect(listed.data!.canRevoke).toEqual({ issues: true, views: true, documents: true });

      const reader = await signUpTestUser();
      const readerRole = await createRole(asOwner, 'MKT', {
        name: 'Reader',
        permissions: { work_items: { read: true } },
      });
      const invite = await project.invites.post({ email: reader.email, role: 'member' });
      const asReader = authedApi(reader.cookie);
      await asReader.invites({ token: invite.data!.token }).accept.post();
      await project
        .members({ userId: reader.userId })
        .patch({ role: 'member', roleId: readerRole.data!.id });
      const seen = await asReader.projects({ projectKey: 'MKT' }).shares.get();
      expect(seen.data!.issues).toHaveLength(1);
      expect(seen.data!.views).toEqual([]);
      expect(seen.data!.documents).toEqual([]);
      expect(seen.data!.canRevoke).toEqual({ issues: false, views: false, documents: false });
      expect((await asReader.projects({ projectKey: 'MKT' }).shares.delete()).data).toEqual({
        revoked: 0,
      });

      expect((await project.shares.delete()).data).toEqual({ revoked: 3 });
      const after = await project.shares.get();
      expect(after.data).toMatchObject({ issues: [], views: [], documents: [] });

      const outsider = authedApi((await signUpTestUser()).cookie);
      expect((await outsider.projects({ projectKey: 'MKT' }).shares.get()).status).toBe(403);
    });
  });

  // A shared page is read without a session, and with includeChildren its subpages too.
  // Its assets load through the token, and only those of the pages the link opens.
  describe('document sharing', () => {
    type Client = ReturnType<typeof authedApi>;
    const documents = (client: Client) => client.projects({ projectKey: 'MKT' }).documents;
    const codeBlockOf = (text: string) => ({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { blockId: null, language: null },
          content: [{ type: 'text', text }],
        },
      ],
    });

    async function page(client: Client, title: string, parentId: number | null = null) {
      return (await documents(client).post({ title, parentId, content: `# ${title}` })).data!;
    }

    // Root > Child > Grandchild, with Parent above Root and Sibling beside it.
    async function tree() {
      const { asOwner } = await setup();
      const parent = await page(asOwner, 'Parent');
      const root = await page(asOwner, 'Root', parent.id);
      const sibling = await page(asOwner, 'Sibling', parent.id);
      const child = await page(asOwner, 'Child', root.id);
      const grandchild = await page(asOwner, 'Grandchild', child.id);
      return { asOwner, parent, root, sibling, child, grandchild };
    }

    const subpage = (token: string, documentId: number) =>
      api.share.document({ token }).documents({ documentId }).get();

    it('enables a link, serves the page, reports it on the document, then revokes it', async () => {
      const { asOwner, root } = await tree();
      const enabled = await asOwner.documents({ documentId: root.id }).share.post();
      expect(enabled.status).toBe(200);
      const { token } = enabled.data!;

      const shared = await api.share.document({ token }).get();
      expect(shared.status).toBe(200);
      expect(shared.data.document).toMatchObject({ id: root.id, title: 'Root', content: '# Root' });
      expect(shared.data.space).toEqual({ name: 'Marketing', key: 'MKT' });
      expect(shared.data.pages).toEqual([
        { id: root.id, parentId: null, title: 'Root', icon: null },
      ]);

      const read = await asOwner.documents({ documentId: root.id }).get();
      expect(read.data).toMatchObject({ shareToken: token, shareIncludeChildren: false });

      expect((await asOwner.documents({ documentId: root.id }).share.delete()).status).toBe(204);
      expect((await api.share.document({ token }).get()).status).toBe(404);
      const after = await asOwner.documents({ documentId: root.id }).get();
      expect(after.data!.shareToken).toBeNull();
    });

    // A conversion holds the api's one thread, so a read of a link must not convert a page written
    // as Markdown. Such a page keeps the editor JSON made when it was written.
    it('serves a page written as Markdown from the editor JSON stored with it', async () => {
      const { asOwner } = await setup();
      const doc = (
        await documents(asOwner).post({ title: 'Long', content: 'Line\n\n'.repeat(3_000) })
      ).data!;
      expect(doc.contentJson).not.toBeNull();
      const { token } = (await asOwner.documents({ documentId: doc.id }).share.post()).data!;

      const shared = await api.share.document({ token }).get();

      expect(shared.status).toBe(200);
      const blocks = shared.data!.document.contentJson.content as { type: string }[];
      expect(blocks).toHaveLength(3_000);
      expect(new Set(blocks.map((block) => block.type))).toEqual(new Set(['paragraph']));
    });

    // The API stores editor JSON with every page it writes, so a page without it is written to the
    // database, as a release before that one left it.
    async function sharedOldPage(client: Client, content: string) {
      const doc = (await documents(client).post({ title: 'Old', content: 'Old' })).data!;
      await db
        .update(projectDocument)
        .set({ content, contentJson: null })
        .where(eq(projectDocument.id, doc.id));
      const { token } = (await client.documents({ documentId: doc.id }).share.post()).data!;
      const page = async () =>
        (await db.select().from(projectDocument).where(eq(projectDocument.id, doc.id)))[0]!;
      const read = async () => (await api.share.document({ token }).get()).data!.document;
      return { id: doc.id, read, page };
    }

    it('converts a page stored without editor JSON on its first read and keeps the result', async () => {
      const { asOwner } = await setup();
      const old = await sharedOldPage(asOwner, '# Guide\n\nFirst line');
      const before = await old.page();
      expect(before.contentJson).toBeNull();

      const first = await old.read();

      expect(first.contentJson).toMatchObject({
        content: [{ type: 'heading' }, { type: 'paragraph' }],
      });
      expect(await old.page()).toEqual({ ...before, contentJson: first.contentJson });
      expect((await old.read()).contentJson).toEqual(first.contentJson);
    });

    // An editor opens the stored JSON, so this Markdown as code must not be stored. The bound
    // leaves room for a loaded machine.
    it.each([
      ['too large', 'x\n\n'.repeat(30_000)],
      ['nested too deep', '<div>'.repeat(4_000)],
    ])('serves a page %s to convert as its Markdown and stores nothing', async (_, content) => {
      const { asOwner } = await setup();
      const old = await sharedOldPage(asOwner, content);

      const started = performance.now();
      expect((await old.read()).contentJson).toEqual(codeBlockOf(content));

      expect(performance.now() - started).toBeLessThan(1_000);
      expect((await old.page()).contentJson).toBeNull();
    });

    it('copies, duplicates and restores a page past the size of a save after it is read', async () => {
      const { asOwner } = await setup();
      const rows = '| a | b | c |\n'.repeat(2_000);
      const old = await sharedOldPage(asOwner, `| a | b | c |\n| - | - | - |\n${rows}`);
      const page = asOwner.documents({ documentId: old.id });
      const { version } = await old.page();
      await old.read();
      const { contentJson } = await old.page();
      expect(contentJson).not.toBeNull();

      const duplicate = await page.duplicate.post({ version });
      expect(duplicate.status).toBe(201);
      expect(duplicate.data!.contentJson).toEqual(contentJson);
      const copy = await asOwner
        .projects({ projectKey: 'MKT' })
        .copy.post({ key: 'CPY', name: 'Copy', include: { documents: true } });
      expect(copy.status).toBe(201);
      const [revision] = await db
        .select()
        .from(projectDocumentRevision)
        .where(eq(projectDocumentRevision.documentId, old.id))
        .orderBy(desc(projectDocumentRevision.version));
      const restored = await page.revisions({ revisionId: revision!.id }).restore.post({ version });
      expect(restored.status).toBe(200);
    });

    // The api keeps the texts it converted last, so each test reads one it has not seen.
    const newText = () => `# Guide ${crypto.randomUUID()}`;

    it('converts a page once for the readers who read it at the same time', async () => {
      const { asOwner } = await setup();
      const content = newText();
      const old = await sharedOldPage(asOwner, content);
      using conversions = countConversions();

      const reads = await Promise.all(Array.from({ length: 6 }, () => old.read()));

      expect(conversions.of(content)).toBe(1);
      expect(reads.map((read) => read.contentJson)).toEqual(reads.map(() => reads[0]!.contentJson));
    });

    // Restores a page to a version stored without editor JSON and reads it, twice.
    async function restoreAndReadTwice(
      client: Client,
      content: string,
      between?: () => Promise<unknown>,
    ) {
      const old = await sharedOldPage(client, content);
      const page = client.documents({ documentId: old.id });
      const saved = await page.patch({ version: (await old.page()).version, content: 'New' });
      expect(saved.status).toBe(200);
      const [legacy] = await db
        .select()
        .from(projectDocumentRevision)
        .where(
          and(
            eq(projectDocumentRevision.documentId, old.id),
            isNull(projectDocumentRevision.contentJson),
          ),
        );

      for (const next of ['Newer', 'Newest']) {
        const restored = await page
          .revisions({ revisionId: legacy!.id })
          .restore.post({ version: (await old.page()).version });
        expect(restored.status).toBe(200);
        expect((await old.page()).contentJson).toBeNull();
        await old.read();
        await page.patch({ version: (await old.page()).version, content: next });
        await between?.();
      }
    }

    it('does not convert the text of a version again each time it is restored', async () => {
      const { asOwner } = await setup();
      const content = newText();
      using conversions = countConversions();

      await restoreAndReadTwice(asOwner, content);

      expect(conversions.of(content)).toBe(1);
    });

    it('keeps no more converted pages than the JSON a save may keep', async () => {
      const { asOwner } = await setup();
      const large = await sharedOldPage(asOwner, 'a'.repeat(1_000_000));
      const content = newText();
      using conversions = countConversions();

      await restoreAndReadTwice(asOwner, content, large.read);

      expect(conversions.of(content)).toBe(2);
    });

    it('does not end the editing of a page when its link is read', async () => {
      const { asOwner } = await setup();
      const old = await sharedOldPage(asOwner, '# Guide\n\nFirst line');
      const session = asOwner.documents({ documentId: old.id }).session;
      const opened = (await session.post()).data!;

      expect((await old.read()).contentJson).toEqual(opened.contentJson);

      expect((await session.post()).data!.epoch).toBe(opened.epoch);
    });

    it('serves a page created without text as an empty page', async () => {
      const { asOwner } = await setup();
      const doc = (await documents(asOwner).post({ title: 'Blank' })).data!;
      const { token } = (await asOwner.documents({ documentId: doc.id }).share.post()).data!;

      const shared = await api.share.document({ token }).get();

      const { content } = shared.data!.document.contentJson as { content: { type: string }[] };
      expect(content.map((block) => block.type)).toEqual(['paragraph']);
    });

    it('names the issues of the project the page mentions only when the link shows them', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const issues = asOwner.projects({ projectKey: 'MKT' }).issues;
      const archived = (await issues.post({ columnId, title: 'Old thing' })).data!;
      await db
        .update(issueTable)
        .set({ archivedAt: new Date() })
        .where(eq(issueTable.id, archived.id));
      await createProject(asOwner, { key: 'OPS', name: 'Operations' });
      const content = `See MKT-1, MKT-${archived.sequenceNumber}, MKT-99, OPS-1 and XMKT-1.`;
      const doc = (await documents(asOwner).post({ title: 'Notes', content })).data!;

      const share = asOwner.documents({ documentId: doc.id }).share;
      const { token } = (await share.post()).data!;
      expect((await api.share.document({ token }).get()).data.issues).toEqual([]);

      await share.post({ includeIssues: true });
      const read = await asOwner.documents({ documentId: doc.id }).get();
      expect(read.data).toMatchObject({ shareIncludeIssues: true, shareIncludeChildren: false });
      const state = { name: expect.any(String), color: expect.any(String) };
      const shared = await api.share.document({ token }).get();
      expect(shared.data.issues).toEqual([
        { id: issueId, sequence: 1, title: 'Shared thing', state },
        { id: archived.id, sequence: archived.sequenceNumber, title: 'Old thing', state },
      ]);

      await asOwner.documents({ documentId: doc.id }).share.delete();
      const again = (await share.post()).data!;
      expect((await api.share.document({ token: again.token }).get()).data.issues).toEqual([]);
    });

    it('opens a named issue through the link, reduced, and nothing else', async () => {
      const { asOwner, issueId, columnId } = await setup();
      const issues = asOwner.projects({ projectKey: 'MKT' }).issues;
      const other = (await issues.post({ columnId, title: 'Not named' })).data!;
      const root = await page(asOwner, 'Root');
      const child = (
        await documents(asOwner).post({ title: 'Child', parentId: root.id, content: 'See MKT-1.' })
      ).data!;
      const share = asOwner.documents({ documentId: root.id }).share;
      const { token } = (await share.post({ includeChildren: true })).data!;
      const open = (id: number) => api.share.document({ token }).issues({ issueId: id }).get();

      expect((await open(issueId)).status).toBe(404);
      await share.post({ includeIssues: true });
      const opened = await open(issueId);
      expect(opened.status).toBe(200);
      expect(opened.data.issue).toMatchObject({
        id: issueId,
        title: 'Shared thing',
        shareToken: null,
      });
      expect(opened.data.issue.labelIds).toEqual([]);
      expect(opened.data.feed).toEqual([]);
      expect((await open(other.id)).status).toBe(404);

      const listed = await asOwner.issues({ issueId }).share.documents.get();
      expect(listed.data).toEqual([{ documentId: root.id, title: 'Root', expiresAt: null }]);
      expect((await asOwner.issues({ issueId: other.id }).share.documents.get()).data).toEqual([]);

      await share.post({ includeChildren: false });
      expect((await open(issueId)).status).toBe(404);
      expect((await asOwner.issues({ issueId }).share.documents.get()).data).toEqual([]);
      expect(child.id).toBeGreaterThan(0);
    });

    it('closes its links while the project has Docs turned off, and keeps them', async () => {
      const { asOwner, issueId } = await setup();
      const project = asOwner.projects({ projectKey: 'MKT' });
      const doc = (await documents(asOwner).post({ title: 'Notes', content: 'See MKT-1.' })).data!;
      const other = (await documents(asOwner).post({ title: 'Other' })).data!;
      const asset = (
        await asOwner.documents({ documentId: doc.id }).assets.post({
          file: new File(['bytes'], 'shot.png', { type: 'image/png' }),
        })
      ).data!;
      const share = asOwner.documents({ documentId: doc.id }).share;
      const { token } = (await share.post({ includeIssues: true })).data!;
      const link = api.share.document({ token });
      const reads = async () => [
        (await link.get()).status,
        (await link.assets({ publicId: asset.id }).raw.get()).status,
        (await link.issues({ issueId }).get()).status,
      ];
      expect(await reads()).toEqual([200, 200, 200]);

      await project.settings.patch({ features: { documents: false } });
      expect(await reads()).toEqual([404, 404, 404]);
      expect((await asOwner.issues({ issueId }).share.documents.get()).data).toEqual([]);
      expect((await asOwner.documents({ documentId: other.id }).share.post()).status).toBe(403);
      const listed = await project.shares.get();
      expect(listed.data!.documents.map((row) => row.id)).toEqual([doc.id]);

      await project.settings.patch({ features: { documents: true } });
      expect(await reads()).toEqual([200, 200, 200]);

      await project.settings.patch({ features: { documents: false } });
      expect((await share.delete()).status).toBe(204);
      await project.settings.patch({ features: { documents: true } });
      expect((await link.get()).status).toBe(404);
    });

    it('opens the subpages only when the link includes them, never the parent or a sibling', async () => {
      const { asOwner, parent, root, sibling, child, grandchild } = await tree();
      const { token } = (await asOwner.documents({ documentId: root.id }).share.post()).data!;
      expect((await subpage(token, child.id)).status).toBe(404);

      const same = await asOwner
        .documents({ documentId: root.id })
        .share.post({ includeChildren: true });
      expect(same.data!.token).toBe(token);
      const shared = await api.share.document({ token }).get();
      expect(shared.data.pages.map((p: { id: number }) => p.id)).toEqual([
        root.id,
        child.id,
        grandchild.id,
      ]);
      const opened = await subpage(token, grandchild.id);
      expect(opened.status).toBe(200);
      expect(opened.data.document).toMatchObject({ id: grandchild.id, title: 'Grandchild' });
      expect((await subpage(token, parent.id)).status).toBe(404);
      expect((await subpage(token, sibling.id)).status).toBe(404);

      await asOwner.documents({ documentId: root.id }).share.post({ includeChildren: false });
      expect((await subpage(token, child.id)).status).toBe(404);
    });

    it('leaves private and archived subpages and everything below them out', async () => {
      const { asOwner, root, child, grandchild } = await tree();
      const secret = (
        await documents(asOwner).post({ title: 'Secret', parentId: root.id, isPrivate: true })
      ).data!;
      const { token } = (
        await asOwner.documents({ documentId: root.id }).share.post({ includeChildren: true })
      ).data!;
      expect((await subpage(token, secret.id)).status).toBe(404);

      await asOwner.documents({ documentId: child.id }).archive.post({ version: child.version });
      const shared = await api.share.document({ token }).get();
      expect(shared.data.pages.map((p: { id: number }) => p.id)).toEqual([root.id]);
      expect((await subpage(token, child.id)).status).toBe(404);
      expect((await subpage(token, grandchild.id)).status).toBe(404);
    });

    it('serves no archived page, and refuses to share one', async () => {
      const { asOwner, root, sibling } = await tree();
      const { token } = (await asOwner.documents({ documentId: root.id }).share.post()).data!;
      await asOwner.documents({ documentId: root.id }).archive.post({ version: root.version });
      expect((await api.share.document({ token }).get()).status).toBe(404);

      await asOwner.documents({ documentId: sibling.id }).archive.post({
        version: sibling.version,
      });
      const res = await asOwner.documents({ documentId: sibling.id }).share.post();
      expect(res.status).toBe(409);
    });

    it('revokes the link of an archived page and of the subpages archived with it', async () => {
      const { asOwner, root, child } = await tree();
      const rootShare = asOwner.documents({ documentId: root.id }).share;
      const childShare = asOwner.documents({ documentId: child.id }).share;
      const { token } = (await rootShare.post({ includeChildren: true })).data!;
      const { token: childToken } = (await childShare.post()).data!;

      await asOwner.documents({ documentId: root.id }).archive.post({ version: root.version });
      const [rootRow, childRow] = await Promise.all(
        [root.id, child.id].map(
          async (id) => (await asOwner.documents({ documentId: id }).get()).data!,
        ),
      );
      expect(rootRow).toMatchObject({ shareToken: null, shareIncludeChildren: false });
      expect(childRow.shareToken).toBeNull();
      expect((await api.share.document({ token }).get()).status).toBe(404);
      expect((await api.share.document({ token: childToken }).get()).status).toBe(404);

      await asOwner.documents({ documentId: root.id }).restore.post({ version: rootRow.version });
      const restored = (await asOwner.documents({ documentId: root.id }).get()).data!;
      expect(restored.shareToken).toBeNull();
      expect((await api.share.document({ token }).get()).status).toBe(404);
      const again = (await rootShare.post()).data!;
      expect(again.token).not.toBe(token);
    });

    it('has no link for a private page, and making a page private revokes it', async () => {
      const { asOwner, root } = await tree();
      const secret = (await documents(asOwner).post({ title: 'Secret', isPrivate: true })).data!;
      expect((await asOwner.documents({ documentId: secret.id }).share.post()).status).toBe(404);

      const { token } = (await asOwner.documents({ documentId: root.id }).share.post()).data!;
      const made = await asOwner.documents({ documentId: root.id }).access.post({
        version: root.version,
        isPrivate: true,
      });
      expect(made.data).toMatchObject({ isPrivate: true, shareToken: null });
      await asOwner.documents({ documentId: root.id }).access.post({
        version: made.data!.version,
        isPrivate: false,
      });
      expect((await api.share.document({ token }).get()).status).toBe(404);
    });

    it('expires like an issue link and starts a new one without the subpages', async () => {
      const { asOwner, root } = await tree();
      const first = (
        await asOwner.documents({ documentId: root.id }).share.post({
          includeChildren: true,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        })
      ).data!;
      await db
        .update(projectDocument)
        .set({ shareExpiresAt: new Date(Date.now() - 1000) })
        .where(eq(projectDocument.id, root.id));
      expect((await api.share.document({ token: first.token }).get()).status).toBe(404);
      const read = await asOwner.documents({ documentId: root.id }).get();
      expect(read.data).toMatchObject({ shareToken: null, shareExpiresAt: null });

      expect(await sweepExpiredShares()).toBe(1);
      const again = (await asOwner.documents({ documentId: root.id }).share.post()).data!;
      expect(again.token).not.toBe(first.token);
      expect(again.expiresAt).toBeNull();
      const reread = await asOwner.documents({ documentId: root.id }).get();
      expect(reread.data!.shareIncludeChildren).toBe(false);
      expect((await api.share.document({ token: first.token }).get()).status).toBe(404);
    });

    it('takes the permission to edit documents', async () => {
      const { asOwner, root } = await tree();
      const readerRole = await createRole(asOwner, 'MKT', {
        name: 'Reader',
        permissions: { documents: { read: true } },
      });
      const user = await signUpTestUser();
      const invite = await asOwner
        .projects({ projectKey: 'MKT' })
        .invites.post({ email: user.email, role: 'member' });
      const reader = authedApi(user.cookie);
      await reader.invites({ token: invite.data!.token }).accept.post();
      await asOwner
        .projects({ projectKey: 'MKT' })
        .members({ userId: user.userId })
        .patch({ role: 'member', roleId: readerRole.data!.id });
      expect((await reader.documents({ documentId: root.id }).share.post()).status).toBe(403);
      expect((await reader.documents({ documentId: root.id }).share.delete()).status).toBe(403);

      // Documents edit shares the page; turning on linked issues also takes work_items edit.
      const editorRole = await createRole(asOwner, 'MKT', {
        name: 'Doc editor',
        permissions: {
          documents: { read: true, create: true, edit: true },
          work_items: { read: true },
        },
      });
      await asOwner
        .projects({ projectKey: 'MKT' })
        .members({ userId: user.userId })
        .patch({ role: 'member', roleId: editorRole.data!.id });
      const share = reader.documents({ documentId: root.id }).share;
      expect((await share.post({ includeChildren: true })).status).toBe(200);
      expect((await share.post({ includeIssues: true })).status).toBe(403);
      expect((await share.post({ includeIssues: false })).status).toBe(200);

      const outsider = authedApi((await signUpTestUser()).cookie);
      expect((await outsider.documents({ documentId: root.id }).share.post()).status).toBe(403);
      expect((await asOwner.documents({ documentId: 999999 }).share.post()).status).toBe(404);
    });

    it('serves the assets of the pages the link opens and no others', async () => {
      const { asOwner, root, sibling, child } = await tree();
      const upload = async (documentId: number) =>
        (
          await asOwner.documents({ documentId }).assets.post({
            file: new File([`bytes of ${documentId}`], 'shot.png', { type: 'image/png' }),
          })
        ).data!;
      const own = await upload(root.id);
      const below = await upload(child.id);
      const beside = await upload(sibling.id);
      await asOwner.documents({ documentId: root.id }).patch({
        version: root.version,
        content: `![own](/protected-media${own.url})\n\n![beside](/protected-media${beside.url})`,
        cover: `/protected-media${own.url}`,
      });

      const { token } = (await asOwner.documents({ documentId: root.id }).share.post()).data!;
      const shared = await api.share.document({ token }).get();
      expect(shared.data.document.cover).toBe(
        `/media/share/document/${token}/assets/${own.id}/raw`,
      );
      const json = JSON.stringify(shared.data.document.contentJson);
      expect(json).toContain(`"src":"/media/share/document/${token}/assets/${own.id}/raw"`);
      expect(json).toContain(`"src":"/media/share/document/${token}/assets/${beside.id}/raw"`);
      expect(shared.data.document.content).not.toContain(token);

      const asset = (publicId: string) =>
        api.share.document({ token }).assets({ publicId }).raw.get();
      const served = await asset(own.id);
      expect(served.status).toBe(200);
      expect(String(served.data)).toBe(`bytes of ${root.id}`);
      expect(served.response.headers.get('x-content-type-options')).toBe('nosniff');
      expect((await asset(beside.id)).status).toBe(404);
      expect((await asset(below.id)).status).toBe(404);

      await asOwner.documents({ documentId: root.id }).share.post({ includeChildren: true });
      expect((await asset(below.id)).status).toBe(200);
      expect((await asset(beside.id)).status).toBe(404);

      await asOwner.documents({ documentId: root.id }).share.delete();
      expect((await asset(own.id)).status).toBe(404);
    });

    it('puts the token into no URL of another host', async () => {
      const { asOwner, root } = await tree();
      const own = (
        await asOwner.documents({ documentId: root.id }).assets.post({
          file: new File(['bytes'], 'shot.png', { type: 'image/png' }),
        })
      ).data!;
      const local = `/protected-media${own.url}`;
      const external = [
        `https://other.example/projects/a${own.url}`,
        `https://other.example${own.url}`,
        `https://other.example${local}`,
      ];
      const sharedAs = async (body: Record<string, unknown>) => {
        const current = (await asOwner.documents({ documentId: root.id }).get()).data!;
        await asOwner
          .documents({ documentId: root.id })
          .patch({ version: current.version, cover: external[1], ...body });
        const { token } = (await asOwner.documents({ documentId: root.id }).share.post()).data!;
        const { document } = (await api.share.document({ token }).get()).data!;
        const json = JSON.stringify(document.contentJson);
        expect(document.cover).toBe(external[1]);
        expect(document.content).not.toContain(token);
        expect(json.split(token)).toHaveLength(2);
        expect(json).toContain(`"src":"/media/share/document/${token}/assets/${own.id}/raw"`);
        for (const url of external) expect(json).toContain(`"${url}"`);
      };

      await sharedAs({
        content:
          `![own](${local})\n\n![a](${external[0]})\n\n[b](${external[1]})\n\n` +
          `<img src="${external[2]}">`,
      });
      const link = (href: string) => ({
        type: 'paragraph',
        content: [{ type: 'text', text: 'Link', marks: [{ type: 'link', attrs: { href } }] }],
      });
      await sharedAs({
        content: 'Page',
        contentJson: {
          type: 'doc',
          content: [
            { type: 'image', attrs: { src: local } },
            { type: 'image', attrs: { src: external[0] } },
            link(external[1]),
            { type: 'image', attrs: { src: external[2] } },
          ],
        },
      });
    });
  });

  describe('shared issue attachments', () => {
    function upload(
      client: ReturnType<typeof authedApi>,
      issueId: number,
      name: string,
      body: string,
    ) {
      return client.issues({ issueId }).attachments.post({
        file: new File([body], name, { type: 'image/png' }),
      });
    }

    it('serves shared issue attachments via token when requireAttachmentAuth is on and stops on revoke or expiry', async () => {
      const { asOwner, issueId, columnId } = await setup();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });

      const otherIssue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Other' })
      ).data!;
      const inDesc = (await upload(asOwner, issueId, 'desc.png', 'desc-bytes')).data!;
      const inComment = (await upload(asOwner, issueId, 'comment.png', 'comment-bytes')).data!;
      const inField = (await upload(asOwner, issueId, 'field.png', 'field-bytes')).data!;
      const foreign = (await upload(asOwner, otherIssue.id, 'other.png', 'other-bytes')).data!;

      const mdField = (
        await asOwner.projects({ projectKey: 'MKT' })['custom-fields'].post({
          name: 'Notes',
          fieldType: 'markdown',
          showInBody: true,
        })
      ).data!;
      const externalUrl = `https://other.example/media/attachments/${inDesc.id}/raw`;
      const storedDesc = `![desc](/media${inDesc.url})\n\n![ext](${externalUrl})`;
      await asOwner.issues({ issueId }).patch({ description: storedDesc });
      await asOwner
        .issues({ issueId })
        .fields({ fieldId: mdField.id })
        .put({ value: `![field](/media${inField.url})` });
      await asOwner.issues({ issueId }).comments.post({ body: `![c](/media${inComment.url})` });

      // Direct raw route is blocked anonymously.
      expect((await api.attachments({ publicId: inDesc.id }).raw.get()).status).toBe(401);

      // Non-extended share: serves description attachment, hides comment/field and other issue.
      const { token } = (await asOwner.issues({ issueId }).share.post()).data!;
      const basic = await api.share.issue({ token }).get();
      expect(basic.status).toBe(200);
      expect(basic.data.issue.description).toContain(
        `/media/share/issue/${token}/attachments/${inDesc.id}/raw`,
      );
      expect(basic.data.issue.description).toContain(externalUrl);
      // Stored description in DB is unchanged.
      expect((await asOwner.issues({ issueId }).get()).data!.description).toBe(storedDesc);

      const getFile = (publicId: string) =>
        api.share.issue({ token }).attachments({ publicId }).raw.get();
      const descRes = await getFile(inDesc.id);
      expect(descRes.status).toBe(200);
      expect(String(descRes.data)).toBe('desc-bytes');
      expect(descRes.response.headers.get('x-content-type-options')).toBe('nosniff');
      expect((await getFile(inComment.id)).status).toBe(404);
      expect((await getFile(inField.id)).status).toBe(404);
      expect((await getFile(foreign.id)).status).toBe(404);

      // Extended share: serves comment and custom field attachments too, still refuses other issue.
      await asOwner.issues({ issueId }).share.post({ extended: true });
      const extended = await api.share.issue({ token }).get();
      expect(extended.data.issue.fields[0].value).toContain(
        `/media/share/issue/${token}/attachments/${inField.id}/raw`,
      );
      expect(
        extended.data.feed.some((f: { body: string | null }) =>
          f.body?.includes(`/media/share/issue/${token}/attachments/${inComment.id}/raw`),
        ),
      ).toBe(true);
      expect((await getFile(inComment.id)).status).toBe(200);
      expect((await getFile(inField.id)).status).toBe(200);
      expect((await getFile(foreign.id)).status).toBe(404);

      // Turning off instance sharing closes the attachment route.
      await asOwner.god['sharing-settings'].put({ enabled: false });
      expect((await getFile(inDesc.id)).status).toBe(404);
      await asOwner.god['sharing-settings'].put({ enabled: true });
      expect((await getFile(inDesc.id)).status).toBe(200);

      // Expiring the link stops serving attachments at once.
      await db
        .update(issueTable)
        .set({ shareExpiresAt: new Date(Date.now() - 1000) })
        .where(eq(issueTable.id, issueId));
      expect((await getFile(inDesc.id)).status).toBe(404);

      // Re-enabling issues a new token; revoking it stops serving attachments.
      const fresh = (await asOwner.issues({ issueId }).share.post()).data!.token;
      expect(
        (await api.share.issue({ token: fresh }).attachments({ publicId: inDesc.id }).raw.get())
          .status,
      ).toBe(200);
      await asOwner.issues({ issueId }).share.delete();
      expect(
        (await api.share.issue({ token: fresh }).attachments({ publicId: inDesc.id }).raw.get())
          .status,
      ).toBe(404);
    });

    it('serves attachments of issues visible in a shared view and blocks excluded or archived ones', async () => {
      const { asOwner, issueId, columnId } = await setup();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });
      const board = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
      const secondCol = board.columns[1].id;

      const hidden = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: secondCol, title: 'Excluded' })
      ).data!;
      const archived = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Archived' })
      ).data!;

      const visibleFile = (await upload(asOwner, issueId, 'v.png', 'visible-bytes')).data!;
      const hiddenFile = (await upload(asOwner, hidden.id, 'h.png', 'hidden-bytes')).data!;
      const archivedFile = (await upload(asOwner, archived.id, 'a.png', 'archived-bytes')).data!;

      await asOwner.issues({ issueId }).patch({ description: `![v](/media${visibleFile.url})` });
      await asOwner
        .issues({ issueId: hidden.id })
        .patch({ description: `![h](/media${hiddenFile.url})` });
      await asOwner
        .issues({ issueId: archived.id })
        .patch({ description: `![a](/media${archivedFile.url})` });
      await asOwner.issues({ issueId: archived.id }).archive.post();

      const view = (
        await asOwner.projects({ projectKey: 'MKT' }).views.post({
          name: 'First column only',
          filters: {
            conditions: [{ id: 'c1', field: 'status', op: 'is', values: [columnId] }],
          },
        })
      ).data!;
      const { token } = (await asOwner.views({ viewId: view.id }).share.post()).data!;

      const viewIssue = await api.share.view({ token }).issues({ issueId }).get();
      expect(viewIssue.data.issue.description).toContain(
        `/media/share/view/${token}/attachments/${visibleFile.id}/raw`,
      );

      const getFile = (publicId: string) =>
        api.share.view({ token }).attachments({ publicId }).raw.get();
      const ok = await getFile(visibleFile.id);
      expect(ok.status).toBe(200);
      expect(String(ok.data)).toBe('visible-bytes');
      expect((await getFile(hiddenFile.id)).status).toBe(404);
      expect((await getFile(archivedFile.id)).status).toBe(404);

      await asOwner.views({ viewId: view.id }).share.delete();
      expect((await getFile(visibleFile.id)).status).toBe(404);
    });

    it('serves attachments of issues opened from a shared document only while includeIssues is on', async () => {
      const { asOwner, issueId, columnId } = await setup();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });
      const unnamed = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Unlinked' })
      ).data!;
      const linkedFile = (await upload(asOwner, issueId, 'l.png', 'linked-bytes')).data!;
      const unnamedFile = (await upload(asOwner, unnamed.id, 'u.png', 'unnamed-bytes')).data!;
      await asOwner.issues({ issueId }).patch({ description: `![l](/media${linkedFile.url})` });
      await asOwner
        .issues({ issueId: unnamed.id })
        .patch({ description: `![u](/media${unnamedFile.url})` });

      const doc = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .documents.post({ title: 'Spec', content: 'References MKT-1 only.' })
      ).data!;
      const { token } = (
        await asOwner.documents({ documentId: doc.id }).share.post({ includeIssues: false })
      ).data!;
      const getFile = (publicId: string) =>
        api.share.document({ token }).attachments({ publicId }).raw.get();

      expect((await getFile(linkedFile.id)).status).toBe(404);

      await asOwner.documents({ documentId: doc.id }).share.post({ includeIssues: true });
      const docIssue = await api.share.document({ token }).issues({ issueId }).get();
      expect(docIssue.data.issue.description).toContain(
        `/media/share/document/${token}/attachments/${linkedFile.id}/raw`,
      );
      const ok = await getFile(linkedFile.id);
      expect(ok.status).toBe(200);
      expect(String(ok.data)).toBe('linked-bytes');
      expect((await getFile(unnamedFile.id)).status).toBe(404);

      await asOwner.documents({ documentId: doc.id }).share.delete();
      expect((await getFile(linkedFile.id)).status).toBe(404);
    });

    it('refuses unembedded, edited-out, and out-of-window attachments on extended issue and view shares', async () => {
      const { asOwner, issueId } = await setup();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });

      const unembedded = (await upload(asOwner, issueId, 'secret.png', 'unembedded-bytes')).data!;
      const editedOut = (await upload(asOwner, issueId, 'edited.png', 'edited-bytes')).data!;
      const inOldComment = (await upload(asOwner, issueId, 'old-comment.png', 'old-comment-bytes'))
        .data!;

      // Embedded in a comment that is later edited to drop the embed.
      const comment = (
        await asOwner.issues({ issueId }).comments.post({ body: `![e](/media${editedOut.url})` })
      ).data!;
      await asOwner.comments({ commentId: comment.id }).patch({ body: 'Removed image' });

      // Comment pushed outside the 100-item feed window.
      await db.insert(issueActivity).values({
        issueId,
        kind: 'comment',
        body: `![old](/media${inOldComment.url})`,
        createdAt: new Date(Date.now() - 86_400_000),
      });
      await db.insert(issueActivity).values(
        Array.from({ length: 100 }, (_, i) => ({
          issueId,
          kind: 'comment',
          body: `filler ${i}`,
          createdAt: new Date(Date.now() - (100 - i) * 1000),
        })),
      );

      const { token: issueToken } = (
        await asOwner.issues({ issueId }).share.post({ extended: true })
      ).data!;
      const getIssueFile = (publicId: string) =>
        api.share.issue({ token: issueToken }).attachments({ publicId }).raw.get();
      expect((await getIssueFile(unembedded.id)).status).toBe(404);
      expect((await getIssueFile(editedOut.id)).status).toBe(404);
      expect((await getIssueFile(inOldComment.id)).status).toBe(404);

      const view = (await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'All' }))
        .data!;
      const { token: viewToken } = (
        await asOwner.views({ viewId: view.id }).share.post({ extended: true })
      ).data!;
      const getViewFile = (publicId: string) =>
        api.share.view({ token: viewToken }).attachments({ publicId }).raw.get();
      expect((await getViewFile(unembedded.id)).status).toBe(404);
      expect((await getViewFile(editedOut.id)).status).toBe(404);
      expect((await getViewFile(inOldComment.id)).status).toBe(404);
    });

    it('rewrites attachment URLs in description activity entries (to and from) on extended shares', async () => {
      const { asOwner, issueId } = await setup();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });

      const inHistoryTo = (await upload(asOwner, issueId, 'hist-to.png', 'hist-to-bytes')).data!;
      const inHistoryFrom = (await upload(asOwner, issueId, 'hist-from.png', 'hist-from-bytes'))
        .data!;

      // Embedded in an older description version (kept in the description activity entry)
      // and then removed from the current description.
      await asOwner.issues({ issueId }).patch({ description: `![to](/media${inHistoryTo.url})` });
      await asOwner.issues({ issueId }).patch({ description: 'Plain current description' });

      // Activity entry carrying a `from` description snapshot (not written by logIssueUpdate).
      await db.insert(issueActivity).values({
        issueId,
        kind: 'activity',
        action: 'description',
        payload: {
          from: { value: `![from](/media${inHistoryFrom.url})` },
          to: { value: 'Plain current description' },
        },
      });

      const { token: issueToken } = (
        await asOwner.issues({ issueId }).share.post({ extended: true })
      ).data!;
      const sharedIssue = await api.share.issue({ token: issueToken }).get();
      expect(sharedIssue.status).toBe(200);
      const descEntries = sharedIssue.data.feed.filter(
        (item: { action: string | null }) => item.action === 'description',
      );
      expect(
        descEntries.some((item: { payload: { to?: { value?: string | null } } }) =>
          item.payload.to?.value?.includes(
            `/media/share/issue/${issueToken}/attachments/${inHistoryTo.id}/raw`,
          ),
        ),
      ).toBe(true);
      expect(
        descEntries.some((item: { payload: { from?: { value?: string | null } } }) =>
          item.payload.from?.value?.includes(
            `/media/share/issue/${issueToken}/attachments/${inHistoryFrom.id}/raw`,
          ),
        ),
      ).toBe(true);

      const getIssueFile = (publicId: string) =>
        api.share.issue({ token: issueToken }).attachments({ publicId }).raw.get();
      expect((await getIssueFile(inHistoryTo.id)).status).toBe(200);
      expect((await getIssueFile(inHistoryFrom.id)).status).toBe(200);

      // Turning extended off hides activity-only attachments.
      await asOwner.issues({ issueId }).share.post({ extended: false });
      expect((await getIssueFile(inHistoryTo.id)).status).toBe(404);
      expect((await getIssueFile(inHistoryFrom.id)).status).toBe(404);

      const view = (await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'All' }))
        .data!;
      const { token: viewToken } = (
        await asOwner.views({ viewId: view.id }).share.post({ extended: true })
      ).data!;
      const sharedViewIssue = await api.share.view({ token: viewToken }).issues({ issueId }).get();
      expect(sharedViewIssue.status).toBe(200);
      expect(
        sharedViewIssue.data.feed.some(
          (item: { action: string | null; payload: { to?: { value?: string | null } } }) =>
            item.action === 'description' &&
            item.payload.to?.value?.includes(
              `/media/share/view/${viewToken}/attachments/${inHistoryTo.id}/raw`,
            ),
        ),
      ).toBe(true);

      const getViewFile = (publicId: string) =>
        api.share.view({ token: viewToken }).attachments({ publicId }).raw.get();
      expect((await getViewFile(inHistoryTo.id)).status).toBe(200);
      expect((await getViewFile(inHistoryFrom.id)).status).toBe(200);
    });

    it('never serves or rewrites internal attachments on issue, view, or document shares', async () => {
      const { asOwner, issueId } = await setup();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });

      const secret = (
        await asOwner.issues({ issueId }).attachments.post({
          file: new File(['internal-secret'], 'secret.png', { type: 'image/png' }),
          internal: true,
        })
      ).data!;
      await asOwner
        .issues({ issueId })
        .comments.post({ body: `Internal ![s](/media${secret.url})`, internal: true });
      // Write a description reference directly to verify share routes reject internal rows
      // even if an embed escaped openEmbeddedAttachments.
      await db
        .update(issueTable)
        .set({ description: `Ref ![s](/media${secret.url})` })
        .where(eq(issueTable.id, issueId));

      const issueToken = (await asOwner.issues({ issueId }).share.post({ extended: true })).data!
        .token;
      const view = (await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'All' }))
        .data!;
      const viewToken = (await asOwner.views({ viewId: view.id }).share.post({ extended: true }))
        .data!.token;
      const doc = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .documents.post({ title: 'Spec', content: 'See MKT-1.' })
      ).data!;
      const docToken = (
        await asOwner.documents({ documentId: doc.id }).share.post({ includeIssues: true })
      ).data!.token;

      const sharedIssue = await api.share.issue({ token: issueToken }).get();
      const sharedViewIssue = await api.share.view({ token: viewToken }).issues({ issueId }).get();
      const sharedDocIssue = await api.share
        .document({ token: docToken })
        .issues({ issueId })
        .get();
      for (const bundle of [sharedIssue, sharedViewIssue, sharedDocIssue]) {
        expect(bundle.status).toBe(200);
        expect(bundle.data.issue.description).not.toContain('/media/share/');
      }

      expect(
        (
          await api.share
            .issue({ token: issueToken })
            .attachments({ publicId: secret.id })
            .raw.get()
        ).status,
      ).toBe(404);
      expect(
        (await api.share.view({ token: viewToken }).attachments({ publicId: secret.id }).raw.get())
          .status,
      ).toBe(404);
      expect(
        (
          await api.share
            .document({ token: docToken })
            .attachments({ publicId: secret.id })
            .raw.get()
        ).status,
      ).toBe(404);
    });
  });
});
