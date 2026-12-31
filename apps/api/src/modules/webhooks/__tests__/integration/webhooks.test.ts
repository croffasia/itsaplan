import { describe, it, expect, beforeEach } from 'bun:test';
import { apiKeyApi, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { exampleDrift } from '#tests/helpers/webhooks';
import type { WebhookEventType } from '../../service';
import { onProjectEvent, type ProjectEvent } from '../../emit';
import { createComment } from '#modules/issues/activity';

async function setupOwnerProject() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  // createProject seeds five default columns; the first is the target for issues.
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  return {
    owner,
    asOwner,
    projectId: project.data!.id,
    teamPath: `${project.data!.workspaceSlug}/${project.data!.teamRef}`,
    columnId: view.data!.columns[0].id,
    columns: view.data!.columns,
  };
}

// The payloads queued for a webhook, newest first.
async function payloads(client: Api, webhookId: number) {
  const res = await client.webhooks({ webhookId }).deliveries.get();
  return res.data!.items.map((d) => d.payload as { actor: unknown; data: Record<string, unknown> });
}

// Registers a webhook on MKT and returns its id.
async function createWebhook(
  client: Api,
  events: WebhookEventType[],
  opts: { isActive?: boolean } = {},
): Promise<number> {
  const res = await client.projects({ projectKey: 'MKT' }).webhooks.post({
    url: 'https://example.com/hook',
    events,
    ...opts,
  });
  return res.data!.id;
}

describe('webhooks', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('create and list', () => {
    it('creates a webhook with a generated secret and lists it without the secret', async () => {
      const { asOwner, projectId } = await setupOwnerProject();

      const created = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://example.com/hook',
        events: ['issue.created', 'issue.updated'],
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        projectId,
        url: 'https://example.com/hook',
        events: ['issue.created', 'issue.updated'],
        isActive: true,
      });
      expect(typeof created.data?.id).toBe('number');
      expect(created.data?.secret).toMatch(/^whsec_/);

      const list = await asOwner.projects({ projectKey: 'MKT' }).webhooks.get();
      expect(list.status).toBe(200);
      expect(list.data).toHaveLength(1);
      expect(list.data?.[0]).toMatchObject({ url: 'https://example.com/hook' });
      expect(list.data?.[0]).not.toHaveProperty('secret');
    });

    it('does not return the secret when a webhook is updated', async () => {
      const { asOwner } = await setupOwnerProject();
      const webhookId = await createWebhook(asOwner, ['issue.created']);

      const updated = await asOwner.webhooks({ webhookId }).patch({ isActive: false });
      expect(updated.status).toBe(200);
      expect(updated.data).not.toHaveProperty('secret');
    });

    it('honors an explicit isActive false', async () => {
      const { asOwner } = await setupOwnerProject();
      const created = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://example.com/hook',
        events: ['issue.created'],
        isActive: false,
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({ isActive: false });
    });
  });

  describe('validation', () => {
    it('rejects a non-https url', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'http://example.com/hook',
        events: ['issue.created'],
      });
      expect(res.status).toBe(400);
    });

    it('rejects a url pointing at a private address', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://192.168.0.10/hook',
        events: ['issue.created'],
      });
      expect(res.status).toBe(400);
    });

    it('rejects a url pointing at localhost', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://localhost/hook',
        events: ['issue.created'],
      });
      expect(res.status).toBe(400);
    });

    it('rejects an IPv4-mapped IPv6 url pointing at a private address', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://[::ffff:169.254.169.254]/hook',
        events: ['issue.created'],
      });
      expect(res.status).toBe(400);
    });

    it('rejects a hostname that resolves to a private address', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://localtest.me/hook',
        events: ['issue.created'],
      });
      expect(res.status).toBe(400);
    });

    it('rejects an empty events list', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://example.com/hook',
        events: [],
      });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown event type', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://example.com/hook',
        events: ['issue.exploded'],
      });
      expect(res.status).toBe(400);
      expect(res.error?.value).toMatchObject({ error: 'Unknown webhook event: issue.exploded' });
    });

    it('rejects an empty event name and one past 100 characters', async () => {
      const { asOwner } = await setupOwnerProject();
      const post = (event: string) =>
        asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
          url: 'https://example.com/hook',
          events: [event],
        });
      expect((await post('')).status).toBe(400);
      const longest = await post('x'.repeat(100));
      expect(longest.error?.value).toMatchObject({
        error: `Unknown webhook event: ${'x'.repeat(100)}`,
      });
      const tooLong = await post('x'.repeat(101));
      expect(tooLong.status).toBe(400);
      expect(tooLong.error?.value).not.toMatchObject({ error: expect.stringContaining('Unknown') });
    });

    it('rejects a non-numeric webhook id', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.webhooks({ webhookId: 'abc' }).patch({ isActive: false });
      expect(res.status).toBe(400);
    });
  });

  describe('update', () => {
    it('updates only the provided fields', async () => {
      const { asOwner } = await setupOwnerProject();
      const id = (
        await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
          url: 'https://example.com/hook',
          events: ['issue.created'],
        })
      ).data!.id;

      const patched = await asOwner.webhooks({ webhookId: id }).patch({
        events: ['issue.deleted', 'comment.created'],
        isActive: false,
      });
      expect(patched.status).toBe(200);
      expect(patched.data).toMatchObject({
        url: 'https://example.com/hook',
        events: ['issue.deleted', 'comment.created'],
        isActive: false,
      });
    });

    it('validates the url on update', async () => {
      const { asOwner } = await setupOwnerProject();
      const id = (
        await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
          url: 'https://example.com/hook',
          events: ['issue.created'],
        })
      ).data!.id;

      const res = await asOwner.webhooks({ webhookId: id }).patch({ url: 'http://example.com/x' });
      expect(res.status).toBe(400);
    });

    it('returns 404 when patching a missing webhook', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.webhooks({ webhookId: 999999 }).patch({ isActive: false });
      expect(res.status).toBe(404);
    });
  });

  describe('rotate secret', () => {
    it('replaces the secret and reads the new one', async () => {
      const { asOwner } = await setupOwnerProject();
      const created = await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://example.com/hook',
        events: ['issue.created'],
      });
      const webhookId = created.data!.id;

      const rotated = await asOwner.webhooks({ webhookId }).secret.post();
      expect(rotated.status).toBe(200);
      expect(rotated.data?.secret).toMatch(/^whsec_/);
      expect(rotated.data?.secret).not.toBe(created.data!.secret);

      const read = await asOwner.webhooks({ webhookId }).secret.get();
      expect(read.status).toBe(200);
      expect(read.data).toEqual({ secret: rotated.data!.secret });
    });

    it('returns 404 for a missing webhook', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.webhooks({ webhookId: 999999 }).secret.post();
      expect(res.status).toBe(404);
      expect((await asOwner.webhooks({ webhookId: 999999 }).secret.get()).status).toBe(404);
    });
  });

  describe('delete', () => {
    it('deletes a webhook', async () => {
      const { asOwner } = await setupOwnerProject();
      const id = (
        await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
          url: 'https://example.com/hook',
          events: ['issue.created'],
        })
      ).data!.id;

      const del = await asOwner.webhooks({ webhookId: id }).delete();
      expect(del.status).toBe(204);

      const list = await asOwner.projects({ projectKey: 'MKT' }).webhooks.get();
      expect(list.data).toHaveLength(0);
    });

    it('returns 404 when deleting a missing webhook', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.webhooks({ webhookId: 999999 }).delete();
      expect(res.status).toBe(404);
    });
  });

  describe('deliveries', () => {
    it('returns an empty page for a webhook with no deliveries', async () => {
      const { asOwner } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.created']);

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ items: [], nextCursor: null });
    });

    it('returns 404 for a missing webhook', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.webhooks({ webhookId: 999999 }).deliveries.get();
      expect(res.status).toBe(404);
    });

    it('rejects a non-numeric webhook id', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.webhooks({ webhookId: 'abc' }).deliveries.get();
      expect(res.status).toBe(400);
    });

    it('paginates newest-first with a keyset cursor', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.created']);

      // Three issue.created events queue three deliveries on this webhook.
      for (const title of ['a', 'b', 'c']) {
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title });
      }

      const first = await asOwner
        .webhooks({ webhookId: id })
        .deliveries.get({ query: { limit: 2 } });
      expect(first.status).toBe(200);
      expect(first.data?.items).toHaveLength(2);
      expect(first.data?.nextCursor).not.toBeNull();
      // Newest first: ids strictly descending.
      expect(first.data!.items[0].id).toBeGreaterThan(first.data!.items[1].id);

      const second = await asOwner
        .webhooks({ webhookId: id })
        .deliveries.get({ query: { before: first.data!.nextCursor!, limit: 2 } });
      expect(second.data?.items).toHaveLength(1);
      expect(second.data?.nextCursor).toBeNull();
      // The cursor page continues below the first page's last id.
      expect(second.data!.items[0].id).toBeLessThan(first.data!.items[1].id);
    });
  });

  // emit.ts queues one webhook_delivery per active, subscribed webhook when a
  // domain mutation fires an event. The queued rows are observable through the
  // deliveries endpoint (the delivery worker does not run in tests, so they stay
  // pending). These assert the fan-out selection, not the worker.
  describe('fan-out', () => {
    it('queues a pending delivery for a subscribed active webhook on issue.created', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.created']);

      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' });

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      expect(res.data?.items).toHaveLength(1);
      expect(res.data!.items[0]).toMatchObject({
        eventType: 'issue.created',
        status: 'pending',
        attempts: 0,
        responseStatus: null,
      });
      // The payload uses the Linear-style envelope: action + resource type, with
      // the granular event kept in `event`.
      expect(res.data!.items[0].payload).toMatchObject({
        action: 'create',
        type: 'Issue',
        event: 'issue.created',
      });
    });

    it('does not queue for an inactive webhook', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.created'], { isActive: false });

      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' });

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      expect(res.data?.items).toHaveLength(0);
    });

    it('does not queue for an event the webhook is not subscribed to', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['comment.created']);

      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' });

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      expect(res.data?.items).toHaveLength(0);
    });

    it('fans out to every matching webhook with a shared event id', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const a = await createWebhook(asOwner, ['issue.created']);
      const b = await createWebhook(asOwner, ['issue.created']);

      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' });

      const da = await asOwner.webhooks({ webhookId: a }).deliveries.get();
      const db = await asOwner.webhooks({ webhookId: b }).deliveries.get();
      expect(da.data?.items).toHaveLength(1);
      expect(db.data?.items).toHaveLength(1);
      // One event, one id shared across both deliveries so a receiver can dedupe.
      expect(da.data!.items[0].eventId).toBe(db.data!.items[0].eventId);
    });

    it('fires the granular issue.state_changed alongside issue.updated on a column move', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const view = await asOwner.projects({ projectKey: 'MKT' }).get();
      const otherColumn = view.data!.columns[1].id;
      const id = await createWebhook(asOwner, ['issue.updated', 'issue.state_changed']);

      const issue = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Task' });
      await asOwner.issues({ issueId: issue.data!.id }).patch({ columnId: otherColumn });

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      const types = res.data!.items.map((d) => d.eventType).sort();
      expect(types).toEqual(['issue.state_changed', 'issue.updated']);
    });

    it('queues a delivery on comment.created', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['comment.created']);

      const issue = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Task' });
      await asOwner.issues({ issueId: issue.data!.id }).comments.post({ body: 'looks good' });

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      expect(res.data?.items).toHaveLength(1);
      expect(res.data!.items[0]).toMatchObject({ eventType: 'comment.created' });
    });

    it('queues a delivery on comment.updated and comment.deleted', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['comment.updated', 'comment.deleted']);

      const issue = await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Task' });
      const comment = (
        await asOwner.issues({ issueId: issue.data!.id }).comments.post({ body: 'draft' })
      ).data!;
      await asOwner.comments({ commentId: comment.id }).patch({ body: 'final' });
      await asOwner.comments({ commentId: comment.id }).delete();

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      const byEvent = Object.fromEntries(res.data!.items.map((d) => [d.eventType, d]));
      expect(byEvent['comment.updated']).toMatchObject({
        payload: expect.objectContaining({ action: 'update', type: 'Comment' }),
      });
      expect(byEvent['comment.deleted']).toMatchObject({
        payload: expect.objectContaining({
          action: 'remove',
          type: 'Comment',
          // A delete carries the comment as it last read.
          data: expect.objectContaining({ id: comment.id, body: 'final' }),
        }),
      });
    });
  });

  describe('payload', () => {
    it('names the actor, state, assignee, type, and labels of an issue event', async () => {
      const { owner, asOwner, columnId, columns } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.assigned']);
      const label = (
        await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug', color: '#ff0000' })
      ).data!;
      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Task', labelIds: [label.id] })
      ).data!;

      await asOwner.issues({ issueId: issue.id }).patch({ assigneeUserId: owner.userId });

      const [payload] = await payloads(asOwner, id);
      expect(payload.actor).toEqual({ type: 'human', id: owner.userId, name: 'Owner' });
      expect(payload.data).toMatchObject({
        id: issue.id,
        title: 'Task',
        assigneeUserId: owner.userId,
        assignee: { id: owner.userId, name: 'Owner' },
        delegate: null,
        state: { id: columnId, name: columns[0].name, type: columns[0].stateType },
        labels: [{ id: label.id, name: 'bug', color: '#ff0000' }],
      });
    });

    it('names the labels a label change added and removed', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.label_changed']);
      const labels = asOwner.projects({ projectKey: 'MKT' }).labels;
      const bug = (await labels.post({ name: 'bug' })).data!;
      const ui = (await labels.post({ name: 'ui' })).data!;
      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Task', labelIds: [bug.id] })
      ).data!;

      await asOwner.issues({ issueId: issue.id }).patch({ labelIds: [ui.id] });

      const [payload] = await payloads(asOwner, id);
      expect(payload.data).toMatchObject({
        labels: [{ id: ui.id, name: 'ui' }],
        labelChange: { added: [{ id: ui.id, name: 'ui' }], removed: [{ id: bug.id, name: 'bug' }] },
      });
    });

    it('marks an agent as the actor of what it does', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.created']);
      const created = (
        await createAgent(asOwner, 'MKT', {
          name: 'Triage Bot',
          username: 'triage',
          kind: 'external',
        })
      ).data!;

      const res = await apiKeyApi(created.apiKey!)
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId, title: 'Filed by the agent' });
      expect(res.status).toBe(201);

      const [payload] = await payloads(asOwner, id);
      expect(payload.actor).toEqual({
        type: 'agent',
        id: created.agent.userId,
        name: 'Triage Bot',
      });
    });

    it('carries the issue as it last read on issue.deleted', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.deleted']);
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Doomed' })
      ).data!;

      await asOwner.issues({ issueId: issue.id }).delete();

      const [payload] = await payloads(asOwner, id);
      expect(payload).toMatchObject({ action: 'remove', actor: { type: 'human' } });
      expect(payload.data).toMatchObject({
        id: issue.id,
        identifier: issue.identifier,
        title: 'Doomed',
        state: { id: columnId },
      });
    });

    it('names the issue a comment is on', async () => {
      const { asOwner, columnId, teamPath } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['comment.created']);
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;

      const comment = (
        await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'looks good' })
      ).data!;

      const [payload] = await payloads(asOwner, id);
      const issueLink = `${process.env.APP_URL}/${teamPath}/issue/${issue.identifier}`;
      expect(payload.data.url).toBe(`${issueLink}#comment-${comment.id}`);
      expect(payload.data.issue).toMatchObject({
        id: issue.id,
        identifier: issue.identifier,
        title: 'Task',
        url: issueLink,
      });
    });
  });

  describe('examples', () => {
    it('lists every core event in its group', async () => {
      const { asOwner } = await setupOwnerProject();
      const types = (await asOwner.projects({ projectKey: 'MKT' }).webhooks['event-types'].get())
        .data!;
      expect(types.map((one) => [one.event, one.group])).toEqual([
        ['issue.created', 'issue'],
        ['issue.updated', 'issue'],
        ['issue.deleted', 'issue'],
        ['issue.assigned', 'issue'],
        ['issue.state_changed', 'issue'],
        ['issue.label_changed', 'issue'],
        ['issue.link_changed', 'issue'],
        ['comment.created', 'comment'],
        ['comment.updated', 'comment'],
        ['comment.deleted', 'comment'],
        ['document_comment.created', 'document_comment'],
        ['document_comment.updated', 'document_comment'],
        ['document_comment.deleted', 'document_comment'],
        ['agent_run.finished', 'agent_run'],
      ]);
    });

    // An example drifts from the payload when a payload builder gains or loses a field.
    it('has the keys of the body an issue, a label and a comment event send', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, [
        'issue.created',
        'issue.label_changed',
        'comment.created',
      ]);
      const label = (await asOwner.projects({ projectKey: 'MKT' }).labels.post({ name: 'bug' }))
        .data!;
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;
      await asOwner.issues({ issueId: issue.id }).patch({ labelIds: [label.id] });
      await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'looks good' });

      const types = (await asOwner.projects({ projectKey: 'MKT' }).webhooks['event-types'].get())
        .data!;
      const sentBy = (await asOwner.webhooks({ webhookId: id }).deliveries.get()).data!.items;
      for (const event of ['issue.created', 'issue.label_changed', 'comment.created']) {
        const example = types.find((one) => one.event === event)!.example;
        const payload = sentBy.find((one) => one.eventType === event)!.payload;
        expect(exampleDrift(example, payload)).toEqual([]);
      }
    });

    it('has the keys of the body a page comment event sends', async () => {
      const { asOwner } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['document_comment.created']);
      const page = (await asOwner.projects({ projectKey: 'MKT' }).documents.post({ title: 'Plan' }))
        .data!;
      await asOwner.documents({ documentId: page.id }).comments.post({ body: 'Why?' });

      const types = (await asOwner.projects({ projectKey: 'MKT' }).webhooks['event-types'].get())
        .data!;
      const [sent] = (await asOwner.webhooks({ webhookId: id }).deliveries.get()).data!.items;
      const example = types.find((one) => one.event === 'document_comment.created')!.example;
      expect(exampleDrift(example, sent.payload)).toEqual([]);
    });
  });

  describe('page comments', () => {
    const events: WebhookEventType[] = [
      'document_comment.created',
      'document_comment.updated',
      'document_comment.deleted',
    ];

    it('sends the comment and its page on create, edit, resolve and delete', async () => {
      const { asOwner, teamPath } = await setupOwnerProject();
      const id = await createWebhook(asOwner, events);
      const page = (await asOwner.projects({ projectKey: 'MKT' }).documents.post({ title: 'Plan' }))
        .data!;
      const comments = asOwner.documents({ documentId: page.id }).comments;
      const thread = (await comments.post({ body: 'Why?' })).data!;
      await comments({ commentId: thread.id }).patch({ body: 'Why now?' });
      await comments({ commentId: thread.id }).patch({ resolved: true });
      await comments({ commentId: thread.id }).delete();

      const sent = (await asOwner.webhooks({ webhookId: id }).deliveries.get())
        .data!.items.map(
          (one) => [one.eventType, one.payload as { data: Record<string, unknown> }] as const,
        )
        .reverse();
      expect(sent.map(([event]) => event)).toEqual([
        'document_comment.created',
        'document_comment.updated',
        'document_comment.updated',
        'document_comment.deleted',
      ]);
      const pageUrl = `${process.env.APP_URL}/${teamPath}/MKT/docs/${page.id}`;
      expect(sent[0][1]).toMatchObject({
        action: 'create',
        type: 'DocumentComment',
        data: {
          id: thread.id,
          documentId: page.id,
          parentId: null,
          authorName: 'Owner',
          body: 'Why?',
          resolvedAt: null,
          url: `${pageUrl}?comment=${thread.id}`,
          document: { id: page.id, title: 'Plan', url: pageUrl },
        },
      });
      expect(sent[1][1].data).toMatchObject({ body: 'Why now?', resolvedAt: null });
      expect(sent[2][1].data.resolvedAt).not.toBeNull();
      // A delete carries the comment as it last read.
      expect(sent[3][1]).toMatchObject({ action: 'remove', data: { body: 'Why now?' } });
    });

    it('sends nothing for a comment on a private page', async () => {
      const { asOwner } = await setupOwnerProject();
      const id = await createWebhook(asOwner, events);
      const page = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .documents.post({ title: 'Secret', isPrivate: true })
      ).data!;
      const comments = asOwner.documents({ documentId: page.id }).comments;
      const thread = (await comments.post({ body: 'Why?' })).data!;
      await comments({ commentId: thread.id }).patch({ body: 'Why now?' });
      await comments({ commentId: thread.id }).delete();

      const res = await asOwner.webhooks({ webhookId: id }).deliveries.get();
      expect(res.data!.items).toEqual([]);
    });
  });

  describe('issue.updated for edits outside the issue row', () => {
    it('fires issue.updated with the value and moves updatedAt when a custom field is set', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const scope = asOwner.projects({ projectKey: 'MKT' });
      const field = (await scope['custom-fields'].post({ name: 'Customer', fieldType: 'text' }))
        .data!;
      const id = await createWebhook(asOwner, ['issue.updated']);
      const issue = (await scope.issues.post({ columnId, title: 'Task' })).data!;

      const res = await asOwner
        .issues({ issueId: issue.id })
        .fields({ fieldId: field.id })
        .put({ value: 'ACME' });

      expect(res.status).toBe(200);
      const sent = await payloads(asOwner, id);
      expect(sent).toHaveLength(1);
      expect(sent[0].data).toMatchObject({
        id: issue.id,
        fieldValues: [{ fieldId: field.id, value: 'ACME' }],
      });
      const read = (await asOwner.issues({ issueId: issue.id }).get()).data!;
      expect(read.updatedAt).not.toEqual(issue.updatedAt);
    });

    it('fires issue.updated with the new labels alongside issue.label_changed', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const scope = asOwner.projects({ projectKey: 'MKT' });
      const bug = (await scope.labels.post({ name: 'bug' })).data!;
      const id = await createWebhook(asOwner, ['issue.updated', 'issue.label_changed']);
      const issue = (await scope.issues.post({ columnId, title: 'Task' })).data!;

      await asOwner.issues({ issueId: issue.id }).patch({ labelIds: [bug.id] });

      const sent = (await asOwner.webhooks({ webhookId: id }).deliveries.get()).data!.items;
      expect(sent.map((d) => d.eventType).sort()).toEqual(['issue.label_changed', 'issue.updated']);
      const updated = sent.find((d) => d.eventType === 'issue.updated')!.payload as {
        data: Record<string, unknown>;
      };
      expect(updated.data).toMatchObject({ id: issue.id, labels: [{ id: bug.id, name: 'bug' }] });
    });

    it('fires issue.updated when deleting a file strips its embed from the description', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;
      const upload = (name: string) =>
        asOwner
          .issues({ issueId: issue.id })
          .attachments.post({ file: new File(['x'], name, { type: 'image/png' }) });
      const shot = (await upload('shot.png')).data!;
      const loose = (await upload('loose.png')).data!;
      await asOwner
        .issues({ issueId: issue.id })
        .patch({ description: `Intro\n\n![shot.png](/media${shot.url})` });
      const id = await createWebhook(asOwner, ['issue.updated']);

      await asOwner.attachments({ publicId: loose.id }).delete();
      expect(await payloads(asOwner, id)).toEqual([]);
      await asOwner.attachments({ publicId: shot.id }).delete();

      const sent = await payloads(asOwner, id);
      expect(sent).toHaveLength(1);
      const read = (await asOwner.issues({ issueId: issue.id }).get()).data!;
      expect(read.description).not.toContain(shot.id);
      expect(sent[0].data).toMatchObject({ id: issue.id, description: read.description });
    });

    it('fires issue.updated when a file kept for an internal comment leaves the description', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;
      const shot = (
        await asOwner
          .issues({ issueId: issue.id })
          .attachments.post({ file: new File(['x'], 'shot.png', { type: 'image/png' }) })
      ).data!;
      const embed = `![shot.png](/media${shot.url})`;
      await asOwner.issues({ issueId: issue.id }).patch({ description: `Intro\n\n${embed}` });
      await asOwner.issues({ issueId: issue.id }).comments.post({ body: embed, internal: true });
      const role = await createRole(asOwner, 'MKT', {
        name: 'File keeper',
        permissions: {
          work_items: { read: true },
          attachments: { create: true, edit: true, delete: true },
        },
      });
      const asKeeper = await addProjectMember(asOwner, 'MKT', role.data!.id);
      const id = await createWebhook(asOwner, ['issue.updated']);

      expect((await asKeeper.attachments({ publicId: shot.id }).delete()).status).toBe(204);

      const sent = await payloads(asOwner, id);
      expect(sent).toHaveLength(1);
      const read = (await asOwner.issues({ issueId: issue.id }).get()).data!;
      expect(read.description).not.toContain(shot.id);
      expect(sent[0].data).toMatchObject({ id: issue.id, description: read.description });
    });
  });

  describe('events without a field edit', () => {
    it('fires issue.updated on archive and restore', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const id = await createWebhook(asOwner, ['issue.updated']);
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;

      await asOwner.issues({ issueId: issue.id }).archive.post({});
      await asOwner.issues({ issueId: issue.id }).restore.post();

      const [restored, archived] = await payloads(asOwner, id);
      expect(archived.data.archivedAt).not.toBeNull();
      expect(restored.data.archivedAt).toBeNull();
    });

    it('fires issue.state_changed for the issues a deleted column moves', async () => {
      const { asOwner, columns } = await setupOwnerProject();
      const [from, to] = columns.filter((c) => c.stateType !== 'backlog');
      const id = await createWebhook(asOwner, ['issue.state_changed']);
      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: from.id, title: 'Task' })
      ).data!;

      await asOwner
        .projects({ projectKey: 'MKT' })
        .columns({ columnId: from.id })
        .delete({ mode: 'move', targetColumnId: to.id });

      const [payload] = await payloads(asOwner, id);
      expect(payload.data).toMatchObject({ id: issue.id, state: { id: to.id } });
    });

    it('fires issue.deleted for the issues a deleted column removes', async () => {
      const { asOwner, columns } = await setupOwnerProject();
      const column = columns.find((c) => c.stateType !== 'backlog')!;
      const id = await createWebhook(asOwner, ['issue.deleted']);
      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: column.id, title: 'Task' })
      ).data!;

      await asOwner
        .projects({ projectKey: 'MKT' })
        .columns({ columnId: column.id })
        .delete({ mode: 'delete' });

      const [payload] = await payloads(asOwner, id);
      expect(payload.data).toMatchObject({
        id: issue.id,
        title: 'Task',
        state: { id: column.id, name: column.name },
      });
    });

    it('fires issue.updated for a subtask whose parent a deleted column removes', async () => {
      const { asOwner, columns } = await setupOwnerProject();
      const [column, other] = columns.filter((c) => c.stateType !== 'backlog');
      const scope = asOwner.projects({ projectKey: 'MKT' });
      const parent = (await scope.issues.post({ columnId: column.id, title: 'Parent' })).data!;
      const subtask = (
        await scope.issues.post({ columnId: other.id, title: 'Subtask', parentId: parent.id })
      ).data!;
      const id = await createWebhook(asOwner, ['issue.updated']);

      await scope.columns({ columnId: column.id }).delete({ mode: 'delete' });

      const sent = await payloads(asOwner, id);
      expect(sent).toHaveLength(1);
      expect(sent[0].data).toMatchObject({ id: subtask.id, parentId: null });
    });
  });

  describe('listeners', () => {
    it('hands an event to a listener with no webhook subscribed, and loads its payload once', async () => {
      const { owner, asOwner, projectId, columnId } = await setupOwnerProject();
      const events: ProjectEvent[] = [];
      const payloads: unknown[][] = [];
      const offFirst = onProjectEvent(async (event) => {
        events.push(event);
        payloads.push(await event.load());
      });
      const offSecond = onProjectEvent(async (event) => {
        payloads.push(await event.load());
      });
      try {
        const issue = await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Task' });

        expect(events.map((e) => [e.projectId, e.type, e.actor])).toEqual([
          [projectId, 'issue.created', owner.userId],
        ]);
        expect(payloads[0]).toEqual([expect.objectContaining({ id: issue.data!.id })]);
        expect(payloads[1]).toBe(payloads[0]);
      } finally {
        offFirst();
        offSecond();
      }
    });

    it('hands a listener the issues a deleted column removes, with no webhook subscribed', async () => {
      const { asOwner, columns } = await setupOwnerProject();
      const column = columns.find((c) => c.stateType !== 'backlog')!;
      const issue = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: column.id, title: 'Task' })
      ).data!;
      const deleted: unknown[] = [];
      const off = onProjectEvent(async (event) => {
        if (event.type === 'issue.deleted') deleted.push(...(await event.load()));
      });
      try {
        await asOwner
          .projects({ projectKey: 'MKT' })
          .columns({ columnId: column.id })
          .delete({ mode: 'delete' });

        expect(deleted).toEqual([expect.objectContaining({ id: issue.id })]);
      } finally {
        off();
      }
    });

    it('hands a quiet comment to no listener and no webhook', async () => {
      const { owner, asOwner, columnId } = await setupOwnerProject();
      const webhookId = await createWebhook(asOwner, ['comment.created']);
      const issue = (
        await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
      ).data!;
      const types: string[] = [];
      const off = onProjectEvent(async (event) => {
        types.push(event.type);
      });
      try {
        const base = { issueId: issue.id, actorUserId: owner.userId };
        await createComment({ ...base, body: 'Said before', quiet: true });
        expect(types).toEqual([]);
        expect(await payloads(asOwner, webhookId)).toEqual([]);

        await createComment({ ...base, body: 'Said now' });
        expect(types).toEqual(['comment.created']);
        expect(await payloads(asOwner, webhookId)).toHaveLength(1);
      } finally {
        off();
      }
    });

    it('keeps the write and the webhooks when a listener throws', async () => {
      const { asOwner, columnId } = await setupOwnerProject();
      const webhookId = await createWebhook(asOwner, ['issue.created']);
      const off = onProjectEvent(async () => {
        throw new Error('listener down');
      });
      try {
        const res = await asOwner
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId, title: 'Task' });

        expect(res.status).toBe(201);
        expect(await payloads(asOwner, webhookId)).toHaveLength(1);
      } finally {
        off();
      }
    });
  });

  describe('access', () => {
    it('returns 404 for an unknown project', async () => {
      const { asOwner } = await setupOwnerProject();
      const res = await asOwner.projects({ projectKey: 'NOPE' }).webhooks.get();
      expect(res.status).toBe(404);
    });

    it('denies a non-member on project-scoped and entity routes', async () => {
      const { asOwner } = await setupOwnerProject();
      const webhookId = (
        await asOwner.projects({ projectKey: 'MKT' }).webhooks.post({
          url: 'https://example.com/hook',
          events: ['issue.created'],
        })
      ).data!.id;

      const outsider = authedApi((await signUpTestUser()).cookie);

      // Guard-thrown 403 is not in Treaty's inferred error-status union, so
      // assert the top-level HTTP status (typed number) rather than error.status.
      const list = await outsider.projects({ projectKey: 'MKT' }).webhooks.get();
      expect(list.status).toBe(403);

      const events = await outsider.projects({ projectKey: 'MKT' }).webhooks['event-types'].get();
      expect(events.status).toBe(403);

      const create = await outsider.projects({ projectKey: 'MKT' }).webhooks.post({
        url: 'https://evil.example.com/hook',
        events: ['issue.created'],
      });
      expect(create.status).toBe(403);

      const patch = await outsider.webhooks({ webhookId }).patch({ isActive: false });
      expect(patch.status).toBe(403);

      const del = await outsider.webhooks({ webhookId }).delete();
      expect(del.status).toBe(403);

      const rotate = await outsider.webhooks({ webhookId }).secret.post();
      expect(rotate.status).toBe(403);

      const readSecret = await outsider.webhooks({ webhookId }).secret.get();
      expect(readSecret.status).toBe(403);

      const deliveries = await outsider.webhooks({ webhookId }).deliveries.get();
      expect(deliveries.status).toBe(403);
    });

    it('never lists the secret and reads it only for a caller who may create or edit webhooks', async () => {
      const { asOwner } = await setupOwnerProject();
      const webhookId = await createWebhook(asOwner, ['issue.created']);

      const readRole = await createRole(asOwner, 'MKT', {
        name: 'Webhook reader',
        permissions: { work_items: { read: true }, webhooks: { read: true } },
      });
      const asReader = await addProjectMember(asOwner, 'MKT', readRole.data!.id);
      const read = await asReader.projects({ projectKey: 'MKT' }).webhooks.get();
      expect(read.status).toBe(200);
      expect(read.data?.[0]).toMatchObject({ id: webhookId });
      expect(read.data?.[0]).not.toHaveProperty('secret');
      expect((await asReader.webhooks({ webhookId }).secret.post()).status).toBe(403);
      expect((await asReader.webhooks({ webhookId }).secret.get()).status).toBe(403);

      const editRole = await createRole(asOwner, 'MKT', {
        name: 'Webhook editor',
        permissions: {
          work_items: { read: true },
          webhooks: { read: true, create: true, edit: true },
        },
      });
      const asEditor = await addProjectMember(asOwner, 'MKT', editRole.data!.id);
      const edited = await asEditor.projects({ projectKey: 'MKT' }).webhooks.get();
      expect(edited.data?.[0]).not.toHaveProperty('secret');
      const editorSecret = await asEditor.webhooks({ webhookId }).secret.get();
      expect(editorSecret.data?.secret).toMatch(/^whsec_/);

      const creatorRole = await createRole(asOwner, 'MKT', {
        name: 'Webhook creator',
        permissions: { work_items: { read: true }, webhooks: { read: true, create: true } },
      });
      const asCreator = await addProjectMember(asOwner, 'MKT', creatorRole.data!.id);
      const listed = await asCreator.projects({ projectKey: 'MKT' }).webhooks.get();
      expect(listed.data?.[0]).not.toHaveProperty('secret');
      const creatorSecret = await asCreator.webhooks({ webhookId }).secret.get();
      expect(creatorSecret.data?.secret).toMatch(/^whsec_/);
      expect(creatorSecret.response.headers.get('cache-control')).toBe('private, no-store');
    });
  });
});
