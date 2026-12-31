import { beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db, teamRole } from '@repo/db';
import { desc, eq } from 'drizzle-orm';
import {
  api,
  apiKeyApi,
  authedApi,
  createProject,
  ownWorkspaceId,
  type Api,
} from '#tests/helpers/app';
import { createAgent, setAgentProjectRole, teamOf } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { actFor } from '#modules/agents/core/run-initiator';
import { enqueueAgentRun, markRunSuccess } from '#modules/agents/core/run-queue';

// A comment is for everyone who reads the issue, or internal: only for those who hold
// internal_comments. For the rest an internal comment does not exist anywhere, and neither do
// the change-log entries about it and the files added with it.

const CLIENT = {
  work_items: { read: true },
  comments: { create: true },
  attachments: { create: true },
};

const inProject = (client: Api) => client.projects({ projectKey: 'MKT' });
const onIssue = (client: Api, issueId: number) => client.issues({ issueId });

// The owner, a teammate on the default role and a client who reads and comments, on one issue.
async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const { columns } = (await inProject(asOwner).get()).data!;
  const issue = (
    await inProject(asOwner).issues.post({ columnId: columns[1].id, title: 'Fix login' })
  ).data!;
  const role = (await createRole(asOwner, 'MKT', { name: 'Client', permissions: CLIENT })).data!;
  const client = await joinProject(asOwner, 'MKT', { roleId: role.id, name: 'Client' });
  const teammate = await joinProject(asOwner, 'MKT', { name: 'Teammate' });
  return { asOwner, client, teammate, issueId: issue.id, issue };
}

const comment = async (
  client: Api,
  issueId: number,
  body: string,
  opts: { internal?: boolean; replyToId?: number } = {},
) => (await onIssue(client, issueId).comments.post({ body, ...opts })).data!;

const bodies = (items: { body: string | null }[] | null) =>
  (items ?? []).flatMap(({ body }) => body ?? []);

const file = (name: string, type = 'image/png') => new File(['x'], name, { type });

const inboxTypes = async (client: Api) =>
  (await client.notifications.get({ query: {} })).data!.items.map(({ type }) => type).sort();

describe('internal comments', () => {
  beforeEach(resetDb);

  describe('who writes what', () => {
    it('lets a client comment, reply, react, change their own and add files, but not edit the issue', async () => {
      const { asOwner, client, issueId } = await setup();
      const asked = await comment(asOwner, issueId, 'Which browser?');

      const reply = await onIssue(client.api, issueId).comments.post({
        body: 'Safari',
        replyToId: asked.id,
      });
      expect(reply.status).toBe(201);
      expect(reply.data).toMatchObject({ body: 'Safari', internal: false });
      const own = client.api.comments({ commentId: reply.data!.id });
      expect((await own.patch({ body: 'Safari 19' })).status).toBe(200);
      expect((await own.reactions.post({ emoji: '👍' })).status).toBe(201);
      const theirs = client.api.comments({ commentId: asked.id });
      expect((await theirs.patch({ body: 'No' })).status).toBe(403);
      expect((await theirs.delete()).status).toBe(403);
      expect((await own.delete()).status).toBe(204);

      const upload = await onIssue(client.api, issueId).attachments.post({ file: file('a.png') });
      expect(upload.status).toBe(201);
      const attachment = client.api.attachments({ publicId: upload.data!.id });
      expect((await attachment.delete()).status).toBe(403);
      expect((await onIssue(client.api, issueId).patch({ title: 'Mine' })).status).toBe(403);
    });

    it('refuses a comment and a file from a role that only reads', async () => {
      const { asOwner, issueId } = await setup();
      const role = await createRole(asOwner, 'MKT', {
        name: 'Reader',
        permissions: { work_items: { read: true } },
      });
      const reader = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });

      const posted = await onIssue(reader.api, issueId).comments.post({ body: 'Hi' });
      expect(posted.status).toBe(403);
      const upload = await onIssue(reader.api, issueId).attachments.post({ file: file('a.png') });
      expect(upload.status).toBe(403);
      expect((await onIssue(reader.api, issueId).attachments.get()).status).toBe(200);
    });

    it('refuses an internal comment and an internal file from a client', async () => {
      const { client, issueId } = await setup();

      const posted = await onIssue(client.api, issueId).comments.post({
        body: 'Secret',
        internal: true,
      });
      expect(posted.status).toBe(403);
      const upload = await onIssue(client.api, issueId).attachments.post({
        file: file('a.png'),
        internal: true,
      });
      expect(upload.status).toBe(403);
    });

    it('lets a role with internal comments alone write only those', async () => {
      const { asOwner, issueId } = await setup();
      const role = await createRole(asOwner, 'MKT', {
        name: 'Adviser',
        permissions: {
          work_items: { read: true },
          internal_comments: { read: true, create: true },
          comments: {},
        },
      });
      const { api: adviser } = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });

      expect((await onIssue(adviser, issueId).comments.post({ body: 'Hi' })).status).toBe(403);
      const internal = await onIssue(adviser, issueId).comments.post({
        body: 'Hi',
        internal: true,
      });
      expect(internal.status).toBe(201);
    });

    it('keeps what a role stored before these rights could do', async () => {
      const { asOwner, issueId } = await setup();
      const memberOf = async (name: string, workItems: Record<string, boolean>) => {
        const role = await createRole(asOwner, 'MKT', { name, permissions: {} });
        await db
          .update(teamRole)
          .set({ permissions: { work_items: workItems } as never })
          .where(eq(teamRole.id, role.data!.id));
        return (await joinProject(asOwner, 'MKT', { roleId: role.data!.id })).api;
      };
      const editor = await memberOf('Editor', { read: true, create: true, edit: true });
      const reader = await memberOf('Viewer', { read: true });

      const posted = await onIssue(editor, issueId).comments.post({ body: 'Hi', internal: true });
      expect(posted.status).toBe(201);
      const { permissions } = (await inProject(editor).get()).data!;
      expect(permissions.comments.create).toBe(true);
      expect(permissions.internal_comments).toMatchObject({ read: true, create: true });
      expect(permissions.attachments).toMatchObject({ create: true, edit: true, delete: false });

      expect((await onIssue(reader, issueId).comments.post({ body: 'Hi' })).status).toBe(403);
      expect(bodies((await onIssue(reader, issueId).feed.get({ query: {} })).data!.items)).toEqual(
        [],
      );
    });
  });

  describe('replies', () => {
    it('makes a reply to an internal comment internal', async () => {
      const { asOwner, teammate, client, issueId } = await setup();
      const secret = await comment(asOwner, issueId, 'Secret', { internal: true });

      const reply = await comment(teammate.api, issueId, 'Agreed', {
        internal: false,
        replyToId: secret.id,
      });
      expect(reply.internal).toBe(true);
      expect(
        bodies((await onIssue(client.api, issueId).feed.get({ query: {} })).data!.items),
      ).toEqual([]);
    });

    it('takes an internal reply to a comment for everyone', async () => {
      const { asOwner, client, issueId } = await setup();
      const question = await comment(client.api, issueId, 'When?');

      const reply = await comment(asOwner, issueId, 'Never', {
        internal: true,
        replyToId: question.id,
      });
      expect(reply.internal).toBe(true);
      const seen = await onIssue(client.api, issueId).feed.get({ query: {} });
      expect(bodies(seen.data!.items)).toEqual(['When?']);
    });

    it('tells a client that a hidden comment is no comment of the issue', async () => {
      const { asOwner, client, issueId } = await setup();
      const secret = await comment(asOwner, issueId, 'Secret', { internal: true });

      const hidden = await onIssue(client.api, issueId).comments.post({
        body: 'Hi',
        replyToId: secret.id,
      });
      const missing = await onIssue(client.api, issueId).comments.post({
        body: 'Hi',
        replyToId: 999_999,
      });
      expect([hidden.status, missing.status]).toEqual([400, 400]);
      expect(hidden.error!.value).toEqual(missing.error!.value);
      const target = client.api.comments({ commentId: secret.id });
      expect((await target.patch({ body: 'Hi' })).status).toBe(404);
      expect((await target.delete()).status).toBe(404);
      expect((await target.reactions.post({ emoji: '👍' })).status).toBe(404);
    });
  });

  describe('what is deleted or moved', () => {
    it('keeps the internal replies when a client deletes the comment above them', async () => {
      const { asOwner, client, issueId } = await setup();
      const asked = await comment(client.api, issueId, 'When is it ready?');
      const answer = await comment(asOwner, issueId, 'Soon', { replyToId: asked.id });
      const direct = await comment(asOwner, issueId, 'Never', {
        replyToId: asked.id,
        internal: true,
      });
      const deeper = await comment(asOwner, issueId, 'Ask Ben', {
        replyToId: answer.id,
        internal: true,
      });
      const under = await comment(asOwner, issueId, 'Asked', { replyToId: deeper.id });

      expect((await client.api.comments({ commentId: asked.id }).delete()).status).toBe(204);
      const feed = (await onIssue(asOwner, issueId).feed.get({ query: {} })).data!.items;
      const left = feed
        .filter(({ kind }) => kind === 'comment')
        .map(({ id, replyToId }) => ({ id, replyToId }))
        .sort((a, b) => a.id - b.id);
      expect(left).toEqual([
        { id: direct.id, replyToId: null },
        { id: deeper.id, replyToId: null },
        { id: under.id, replyToId: deeper.id },
      ]);
    });

    it('deletes them with it for who reads them', async () => {
      const { asOwner, issueId } = await setup();
      const asked = await comment(asOwner, issueId, 'When?');
      await comment(asOwner, issueId, 'Never', { replyToId: asked.id, internal: true });
      await asOwner.comments({ commentId: asked.id }).delete();
      const feed = (await onIssue(asOwner, issueId).feed.get({ query: {} })).data!.items;
      expect(bodies(feed)).toEqual([]);
    });

    it('does not let who reads none here move the issue to where they would', async () => {
      const { asOwner, issueId } = await setup();
      const target = (await createProject(asOwner, { key: 'OPS', name: 'Ops' })).data!;
      const role = await createRole(asOwner, 'MKT', {
        name: 'Mover',
        permissions: {
          work_items: { read: true, create: true, edit: true, delete: true },
          internal_comments: {},
        },
      });
      const mover = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
      const joined = await asOwner
        .projects({ projectKey: 'OPS' })
        .members.post({ userId: mover.userId, role: 'member' });
      expect(joined.status).toBe(204);

      const refused = await onIssue(mover.api, issueId).move.post({ projectId: target.id });
      expect(refused.status).toBe(403);

      // Nor through an agent that reads none in either project.
      const { agent, apiKey } = (
        await createAgent(asOwner, 'MKT', { name: 'Porter', username: 'porter', kind: 'external' })
      ).data!;
      await setAgentProjectRole(asOwner, 'MKT', agent.userId, role.data!.id);
      await asOwner
        .projects({ projectKey: 'OPS' })
        .members.post({ userId: agent.userId, role: 'member', roleId: role.data!.id });
      const byAgent = await actFor({ initiator: mover.userId, runId: null }, () =>
        onIssue(apiKeyApi(apiKey!), issueId).move.post({ projectId: target.id }),
      );
      expect(byAgent.status).toBe(403);

      expect((await onIssue(asOwner, issueId).move.post({ projectId: target.id })).status).toBe(
        200,
      );
    });
  });

  describe('where a comment is read', () => {
    it('is left out of the feed, its groups, its counts and the timeline', async () => {
      const { asOwner, client, issueId } = await setup();
      await comment(asOwner, issueId, 'Open');
      const secret = await comment(asOwner, issueId, 'Secret', { internal: true });
      await asOwner.comments({ commentId: secret.id }).patch({ body: 'Secret two' });

      const read = async (who: Api) => {
        const issue = onIssue(who, issueId);
        const [feed, grouped, counts, stretch] = await Promise.all([
          issue.feed.get({ query: {} }),
          issue.feed.grouped.get({ query: {} }),
          issue.feed.counts.get(),
          issue.timeline.items.get({ query: { from: '2000-01-01T00:00:00.000Z' } }),
        ]);
        return {
          feed: bodies(feed.data!.items),
          grouped: bodies(grouped.data!.groups.flatMap(({ items }) => items)),
          timeline: bodies(stretch.data).sort(),
          comments: counts.data!.comments,
          edited: feed.data!.items.filter(({ action }) => action === 'comment_edited').length,
        };
      };

      expect(await read(client.api)).toEqual({
        feed: ['Open'],
        grouped: ['Open'],
        timeline: ['Open'],
        comments: 1,
        edited: 0,
      });
      expect(await read(asOwner)).toEqual({
        feed: ['Secret two', 'Open'],
        grouped: ['Secret two', 'Open'],
        timeline: ['Open', 'Secret two'],
        comments: 2,
        edited: 1,
      });
    });

    it('is not found by search', async () => {
      const { asOwner, client, issueId } = await setup();
      await comment(asOwner, issueId, 'The zeppelin plan', { internal: true });
      const find = async (who: Api) => [
        (await inProject(who).issues.search.get({ query: { q: 'zeppelin' } })).data!.length,
        (await who.issues.search.get({ query: { q: 'zeppelin' } })).data!.length,
      ];

      expect(await find(client.api)).toEqual([0, 0]);
      expect(await find(asOwner)).toEqual([1, 1]);

      const hit = (await inProject(client.api).issues.search.get({ query: { q: 'login' } })).data!;
      expect(JSON.stringify(hit)).not.toContain('zeppelin');
    });

    it('is left out of the project activity and of the export', async () => {
      const { asOwner, issueId } = await setup();
      const role = await createRole(asOwner, 'MKT', {
        name: 'Exporter',
        permissions: {
          ...CLIENT,
          dashboards: { read: true },
          import_export: { read: true, create: true },
        },
      });
      const { api: exporter } = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
      await comment(asOwner, issueId, 'Open');
      await comment(asOwner, issueId, 'Secret', { internal: true });
      const read = async (who: Api) => {
        const activity = await inProject(who).analytics.activity.get({ query: {} });
        const exported = await inProject(who)['import-jobs'].export.get();
        return [
          bodies(activity.data!.items).sort(),
          exported.data!.issues[0].comments.map(({ body }) => body).sort(),
        ];
      };

      expect(await read(exporter)).toEqual([['Open'], ['Open']]);
      expect(await read(asOwner)).toEqual([
        ['Open', 'Secret'],
        ['Open', 'Secret'],
      ]);
    });

    it('is left out of the feed of an initiative', async () => {
      const { asOwner, issueId } = await setup();
      const role = await createRole(asOwner, 'MKT', {
        name: 'Client with initiatives',
        permissions: { ...CLIENT, initiatives: { read: true } },
      });
      const { api: client } = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
      const initiative = (await inProject(asOwner).initiatives.post({ title: 'Launch' })).data!;
      await onIssue(asOwner, issueId).patch({ initiativeId: initiative.id });
      await comment(asOwner, issueId, 'Open');
      await comment(asOwner, issueId, 'Secret', { internal: true });
      const read = async (who: Api) => {
        const feed = await who.initiatives({ initiativeId: initiative.id }).feed.get({ query: {} });
        const chat = await who
          .discussions({ kind: 'initiative' })({ id: initiative.id })
          .messages.get({ query: {} });
        return [bodies(feed.data!.items).sort(), bodies(chat.data!.items).sort()];
      };

      expect(await read(client)).toEqual([['Open'], ['Open']]);
      expect(await read(asOwner)).toEqual([
        ['Open', 'Secret'],
        ['Open', 'Secret'],
      ]);
    });

    it('is on no public page that shows the issue, whoever opens it', async () => {
      const { asOwner, issueId, issue } = await setup();
      const upload = (
        await onIssue(asOwner, issueId).attachments.post({
          file: file('secret.png'),
          internal: true,
        })
      ).data!;
      const open = await comment(asOwner, issueId, 'Open');
      await comment(asOwner, issueId, `Secret ![](${upload.url})`, { internal: true });
      await comment(asOwner, issueId, 'Secret answer', { internal: true, replyToId: open.id });

      const token = (await onIssue(asOwner, issueId).share.post({ extended: true })).data!.token;
      const view = (await inProject(asOwner).views.post({ name: 'Board', filters: {} })).data!;
      const viewToken = (await asOwner.views({ viewId: view.id }).share.post({ extended: true }))
        .data!.token;
      const page = (
        await inProject(asOwner).documents.post({
          title: 'Notes',
          content: `See MKT-${issue.sequenceNumber}.`,
        })
      ).data!;
      const pageToken = (
        await asOwner.documents({ documentId: page.id }).share.post({ includeIssues: true })
      ).data!.token;

      for (const who of [api, asOwner]) {
        const shared = await who.share.issue({ token }).get();
        const card = await who.share.view({ token: viewToken }).issues({ issueId }).get();
        const named = await who.share.document({ token: pageToken }).issues({ issueId }).get();
        expect(bodies(shared.data!.feed)).toEqual(['Open']);
        expect(bodies(card.data!.feed)).toEqual(['Open']);
        expect(named.data!.feed).toEqual([]);

        const board = await who.share.view({ token: viewToken }).get();
        const document = await who.share.document({ token: pageToken }).get();
        for (const { status, data } of [shared, card, named, board, document]) {
          expect(status).toBe(200);
          expect(JSON.stringify(data)).not.toContain('Secret');
          expect(JSON.stringify(data)).not.toContain(upload.id);
        }
      }
    });

    it('is not sent to a webhook', async () => {
      const { asOwner, issueId } = await setup();
      const hook = await inProject(asOwner).webhooks.post({
        url: 'https://example.com/hook',
        events: ['comment.created', 'comment.updated', 'comment.deleted'],
      });
      const secret = await comment(asOwner, issueId, 'Secret', { internal: true });
      const target = asOwner.comments({ commentId: secret.id });
      await target.patch({ body: 'Secret two' });
      await target.delete();
      await comment(asOwner, issueId, 'Open');

      const sent = await asOwner.webhooks({ webhookId: hook.data!.id }).deliveries.get();
      expect(sent.data!.items).toHaveLength(1);
      expect(JSON.stringify(sent.data!.items[0].payload)).toContain('Open');
    });
  });

  describe('who is told', () => {
    it('tells only its readers of a mention', async () => {
      const { asOwner, client, teammate, issueId } = await setup();
      const names = `@${client.username} @${teammate.username}`;

      const secret = await comment(asOwner, issueId, `Look ${names}`, { internal: true });
      expect(await inboxTypes(client.api)).toEqual([]);
      expect(await inboxTypes(teammate.api)).toEqual(['mentioned']);

      await asOwner.comments({ commentId: secret.id }).patch({ body: `Look again ${names}` });
      expect(await inboxTypes(client.api)).toEqual([]);

      await comment(asOwner, issueId, `Hello ${names}`);
      expect(await inboxTypes(client.api)).toEqual(['mentioned']);
    });

    it('takes a notification away once its reader loses the right', async () => {
      const { asOwner, client, teammate, issueId } = await setup();
      await comment(asOwner, issueId, `Look @${teammate.username}`, { internal: true });
      expect(await inboxTypes(teammate.api)).toEqual(['mentioned']);

      const members = (await inProject(asOwner).members.get()).data!.items;
      const { roleId } = members.find(({ userId }) => userId === client.userId)!;
      await inProject(asOwner)
        .members({ userId: teammate.userId })
        .patch({ role: 'member', roleId });

      expect(await inboxTypes(teammate.api)).toEqual([]);
      const unread = await teammate.api.notifications.unread.get({ query: {} });
      expect(unread.data).toEqual({ unread: 0 });
    });

    it('offers only its readers in the "@" menu', async () => {
      const { asOwner, client, teammate } = await setup();
      const offered = async (internal?: boolean) =>
        (
          await inProject(asOwner)['mention-candidates'].get({
            query: { place: 'comment', internal },
          })
        )
          .data!.map(({ username }) => username)
          .sort();

      expect(await offered()).toEqual([client.username, teammate.username].sort());
      expect(await offered(true)).toEqual([teammate.username]);
    });
  });

  describe('discussions', () => {
    it('leaves it out of the chat, the last message and what is unread', async () => {
      const { asOwner, client, teammate, issueId } = await setup();
      for (const { api: who } of [client, teammate]) await onIssue(who, issueId).watch.post();
      const workspaceId = await ownWorkspaceId(asOwner);
      await comment(asOwner, issueId, 'Open');
      await comment(asOwner, issueId, 'Secret', { internal: true });
      const read = async (who: Api) => {
        const chat = who.discussions({ kind: 'issue' })({ id: issueId });
        const [header, messages, list, unread] = await Promise.all([
          chat.get(),
          chat.messages.get({ query: {} }),
          who.workspaces({ workspaceId }).discussions.get({ query: {} }),
          who.workspaces({ workspaceId }).discussions.unread.get(),
        ]);
        return {
          comments: header.data!.comments,
          canCommentInternally: header.data!.canCommentInternally,
          canComment: header.data!.canComment,
          canAttach: header.data!.canAttach,
          bodies: bodies(messages.data!.items).sort(),
          internal: messages.data!.items.filter(({ internal }) => internal).length,
          last: list.data!.items[0].lastMessage.body,
          unread: list.data!.items[0].unread,
          discussions: unread.data!.unread,
        };
      };

      expect(await read(client.api)).toEqual({
        comments: 1,
        canCommentInternally: false,
        canComment: true,
        canAttach: true,
        bodies: ['Open'],
        internal: 0,
        last: 'Open',
        unread: 1,
        discussions: 1,
      });
      expect(await read(teammate.api)).toEqual({
        comments: 2,
        canCommentInternally: true,
        canComment: true,
        canAttach: true,
        bodies: ['Open', 'Secret'],
        internal: 1,
        last: 'Secret',
        unread: 2,
        discussions: 1,
      });
    });

    it('is not listed for a client while all its comments are internal', async () => {
      const { asOwner, client, issueId } = await setup();
      await onIssue(client.api, issueId).watch.post();
      const workspaceId = await ownWorkspaceId(asOwner);
      await comment(asOwner, issueId, 'Secret', { internal: true });

      const list = await client.api.workspaces({ workspaceId }).discussions.get({ query: {} });
      expect(list.data!.items).toEqual([]);
    });
  });

  describe('agents', () => {
    // Reacts to a mention by anyone in the project.
    const addAgent = async (asOwner: Api, kind: 'internal' | 'external') =>
      (
        await createAgent(asOwner, 'MKT', {
          name: 'Helper',
          username: 'helper',
          kind,
          triggerOnMention: true,
          ...(kind === 'external' && { runnerScope: 'team' as const }),
        })
      ).data!;

    it('shows a run an internal comment started only to its readers, also once the comment is gone', async () => {
      const { asOwner, issueId } = await setup();
      const { agent } = await addAgent(asOwner, 'internal');
      const permissions = { ...CLIENT, ai_agents: { read: true } };
      const role = (await createRole(asOwner, 'MKT', { name: 'Partner', permissions })).data!;
      const partner = await joinProject(asOwner, 'MKT', { roleId: role.id, name: 'Partner' });
      const teamId = await teamOf(asOwner, 'MKT');

      await comment(asOwner, issueId, '@helper open question');
      const secret = await comment(asOwner, issueId, '@helper secret question', { internal: true });
      const runs = async (who: Api) => {
        const lists = await Promise.all([
          onIssue(who, issueId)['agent-runs'].get({ query: {} }),
          who['agent-runs'].queue.get({ query: {} }),
          who.teams({ teamId })['ai-agents']({ agentId: agent.id }).runs.get({ query: {} }),
        ]);
        return lists.map(({ data }) => data!.items.map(({ prompt }) => prompt).sort());
      };
      const shown = ['@helper open question'];
      const all = [...shown, '@helper secret question'];

      expect(await runs(asOwner)).toEqual([all, all, all]);
      expect(await runs(partner.api)).toEqual([shown, shown, shown]);

      const [run] = (
        await onIssue(asOwner, issueId)['agent-runs'].get({ query: {} })
      ).data!.items.filter(({ prompt }) => prompt === all[1]);
      const answer = (who: Api) => who['agent-runs']({ runId: run.id }).get();
      expect((await answer(asOwner)).status).toBe(200);
      expect((await answer(partner.api)).status).toBe(404);

      await asOwner.comments({ commentId: secret.id }).delete();
      expect(await runs(partner.api)).toEqual([shown, shown, shown]);
    });

    it('tells of such a run in the history, the dashboard and the pulse only to its readers', async () => {
      const { asOwner, issueId, issue } = await setup();
      const asAgent = apiKeyApi((await addAgent(asOwner, 'external')).apiKey!);
      const permissions = { ...CLIENT, dashboards: { read: true } };
      const role = (await createRole(asOwner, 'MKT', { name: 'Partner', permissions })).data!;
      const partner = await joinProject(asOwner, 'MKT', { roleId: role.id, name: 'Partner' });
      const runOn = async (body: string, internal: boolean) => {
        await comment(asOwner, issueId, body, { internal });
        const run = (await asAgent['agent-runs'].claim.post()).data!.run!;
        await asAgent['agent-runs']({ runId: run.id }).result.post({ status: 'success' });
        return run.id;
      };
      const seen = async (who: Api) => {
        const { analytics } = inProject(who);
        const query = { days: 7 };
        const projectIds = String(issue.projectId);
        const home = who.analytics;
        const pulse = await analytics.pulse.get({ query: { unit: 'day' } });
        const feed = await onIssue(who, issueId).feed.get({ query: {} });
        return {
          history: feed.data!.items.flatMap(({ action }) =>
            action?.startsWith('agent_') ? action : [],
          ),
          runs: (await analytics['agent-runs'].get({ query: {} })).data!.map(({ id }) => id),
          homeRuns: (await home['agent-runs'].get({ query: { projectIds } })).data!.map(
            ({ id }) => id,
          ),
          total: (await analytics['agent-run-stats'].get({ query })).data!.total,
          homeTotal: (await home['agent-run-stats'].get({ query: { ...query, projectIds } })).data!
            .total,
          pulse: pulse.data!.reduce((sum, { count }) => sum + count, 0),
          workload: (await analytics['agent-workload'].get()).data!.map((one) => one.runsTotal),
          homeWorkload: (await home['agent-workload'].get({ query: { projectIds } })).data!.map(
            (one) => one.runsTotal,
          ),
        };
      };

      const open = await runOn('@helper open question', false);
      const before = await seen(partner.api);
      expect(before).toMatchObject({ runs: [open], homeRuns: [open], total: 1, homeTotal: 1 });
      expect(before).toMatchObject({ workload: [1], homeWorkload: [1] });
      expect(before.history).toHaveLength(2);

      const secret = await runOn('@helper secret question', true);
      expect(await seen(partner.api)).toEqual(before);
      expect(await seen(asOwner)).toMatchObject({
        runs: [secret, open],
        homeRuns: [secret, open],
        total: 2,
        homeTotal: 2,
        pulse: before.pulse + 3,
        workload: [2],
        homeWorkload: [2],
      });
    });

    it('reads none in a run someone outside the team steers, nor in one it asks for', async () => {
      const { asOwner, client, teammate, issueId, issue } = await setup();
      const { agent, apiKey } = await addAgent(asOwner, 'external');
      const asAgent = apiKeyApi(apiKey!);
      await comment(asOwner, issueId, 'Secret', { internal: true });
      const start = (more: {
        openOnly?: boolean;
        parentRunId?: number;
        requestedByUserId?: string;
      }) =>
        enqueueAgentRun({
          agentId: agent.id,
          projectId: issue.projectId,
          issueId: null,
          sourceActivityId: null,
          requestedByUserId: teammate.userId,
          prompt: 'Answer them',
          ...more,
        });
      const seen = (runId: number) =>
        actFor({ initiator: teammate.userId, runId }, async () =>
          bodies((await onIssue(asAgent, issueId).feed.get({ query: {} })).data!.items),
        );

      const steered = await start({ openOnly: true });
      const asked = await start({ parentRunId: steered });
      const ofTheTeam = await start({});
      expect(await seen(steered)).toEqual([]);
      expect(await seen(asked)).toEqual([]);
      expect(await seen(ofTheTeam)).toEqual(['Secret']);

      // Nor in the answer of a run that may have read some.
      const forClient = await start({ requestedByUserId: client.userId });
      const runsSeen = (runId: number | null, initiator: string | null = null) =>
        actFor({ initiator, runId }, async () => {
          const { data } = await inProject(asAgent).analytics['agent-runs'].get({ query: {} });
          return data!.map(({ id }) => id).sort((a, b) => a - b);
        });
      const all = [steered, asked, ofTheTeam, forClient];
      expect(await runsSeen(steered)).toEqual([steered, asked]);
      expect(await runsSeen(ofTheTeam)).toEqual(all);
      expect(await runsSeen(null, client.userId)).toEqual([steered, asked, forClient]);
      expect(await runsSeen(null, teammate.userId)).toEqual(all);

      // A run is deleted with what it was on, and its agent can work on for a moment.
      await db.delete(agentRun).where(eq(agentRun.id, steered));
      expect(await seen(steered)).toEqual([]);
      expect(await runsSeen(steered)).toEqual([asked]);
      const worker = await createAgent(asOwner, 'MKT', {
        name: 'Worker',
        username: 'worker',
        kind: 'external',
        triggerOnAssign: true,
      });
      const delegateUserId = worker.data!.agent.userId;
      const handedOver = await actFor({ initiator: null, runId: steered }, () =>
        onIssue(asAgent, issueId).patch({ delegateUserId }),
      );
      expect(handedOver.status).toBe(200);
      const [next] = await db.select().from(agentRun).orderBy(desc(agentRun.id)).limit(1);
      expect(next).toMatchObject({
        agentId: worker.data!.agent.id,
        openOnly: true,
        parentRunId: null,
      });
    });

    it('goes on after an approval without what its person stopped reading meanwhile', async () => {
      const { asOwner, teammate, issueId, issue } = await setup();
      const { agent, apiKey } = await addAgent(asOwner, 'external');
      const teamId = await teamOf(asOwner, 'MKT');
      await asOwner
        .teams({ teamId })
        ['approval-actions'].put({ actions: ['delete_issue'], ask: true });
      let beforeDecision = async () => {};
      const threadAfter = async () => {
        const runId = await enqueueAgentRun({
          agentId: agent.id,
          projectId: issue.projectId,
          issueId,
          sourceActivityId: null,
          requestedByUserId: teammate.userId,
          prompt: 'Clean up',
        });
        const work = { initiator: teammate.userId, runId };
        await actFor(work, () => onIssue(apiKeyApi(apiKey!), issueId).delete());
        await markRunSuccess(runId, 'Asked', null);
        await beforeDecision();
        const query = { state: 'open' } as const;
        const [{ id }] = (await asOwner['agent-approvals'].get({ query })).data!.items;
        await asOwner['agent-approvals']({ approvalId: id }).decision.post({ approve: false });
        const [next] = await db.select().from(agentRun).where(eq(agentRun.parentRunId, runId));
        return next.threadId;
      };
      const shared = `issue:${issueId}:${issue.projectId}:${agent.id}`;
      expect(await threadAfter()).toBe(shared);

      beforeDecision = async () => {
        const role = await createRole(asOwner, 'MKT', { name: 'Narrowed', permissions: CLIENT });
        const member = inProject(asOwner).members({ userId: teammate.userId });
        expect((await member.patch({ role: 'member', roleId: role.data!.id })).status).toBe(204);
      };
      expect(await threadAfter()).toBe(`${shared}:open`);
    });

    it('has the agent answer internally once the comment that asked is gone', async () => {
      const { asOwner, issueId } = await setup();
      const asAgent = apiKeyApi((await addAgent(asOwner, 'external')).apiKey!);
      const asked = await comment(asOwner, issueId, '@helper secret question', { internal: true });
      await asOwner.comments({ commentId: asked.id }).delete();
      const run = (await asAgent['agent-runs'].claim.post()).data!.run!;
      expect(run.prompt).toContain(`(issueId ${issueId}, internal true)`);
    });

    it('recalls nothing of the internal comments in a run for who does not read them', async () => {
      const { asOwner, client, teammate, issueId } = await setup();
      const asAgent = apiKeyApi((await addAgent(asOwner, 'external')).apiKey!);
      const runBy = async (who: Api, internal = false) => {
        await comment(who, issueId, '@helper what is new?', { internal });
        const run = (await asAgent['agent-runs'].claim.post()).data!.run!;
        await asAgent['agent-runs']({ runId: run.id }).result.post({
          status: 'success',
          output: 'Done',
          sessionId: `session-${run.id}`,
        });
        return { session: `session-${run.id}`, resumed: run.sessionId };
      };

      const internal = await runBy(asOwner, true);
      const first = await runBy(client.api);
      expect(first.resumed).toBeNull();
      expect((await runBy(teammate.api)).resumed).toBe(internal.session);
      expect((await runBy(client.api)).resumed).toBe(first.session);
    });

    it('lets an agent read only what the person it works for reads', async () => {
      const { asOwner, client, teammate, issueId } = await setup();
      const asAgent = apiKeyApi((await addAgent(asOwner, 'external')).apiKey!);
      await comment(asOwner, issueId, 'The zeppelin plan of @helper', { internal: true });
      await comment(asOwner, issueId, 'Open');
      const upload = await onIssue(asOwner, issueId).attachments.post({
        file: file('secret.png'),
        internal: true,
      });
      expect(upload.status).toBe(201);

      const seen = (initiator: string | null) =>
        actFor({ initiator, runId: null }, async () => ({
          feed: bodies((await onIssue(asAgent, issueId).feed.get({ query: {} })).data!.items),
          found: (await inProject(asAgent).issues.search.get({ query: { q: 'zeppelin' } })).data!
            .length,
          files: (await onIssue(asAgent, issueId).attachments.get()).data!.length,
          told: await inboxTypes(asAgent),
        }));

      expect(await seen(client.userId)).toEqual({ feed: ['Open'], found: 0, files: 0, told: [] });
      const all = {
        feed: ['Open', 'The zeppelin plan of @helper'],
        found: 1,
        files: 1,
        told: ['mentioned'],
      };
      expect(await seen(teammate.userId)).toEqual(all);
      expect(await seen(null)).toEqual(all);
    });
  });

  describe('files', () => {
    const upload = async (who: Api, issueId: number, internal?: boolean) =>
      (
        await onIssue(who, issueId).attachments.post({
          file: file('plan.png'),
          ...(internal && { internal }),
        })
      ).data!;
    const files = async (who: Api, issueId: number) =>
      (await onIssue(who, issueId).attachments.get()).data!.map(({ id }) => id);
    const embed = ({ id }: { id: string }) => `![plan](/attachments/${id}/raw)`;

    it('hides an internal file until a text for everyone embeds it', async () => {
      const { asOwner, client, issueId } = await setup();
      const inSecret = await upload(asOwner, issueId, true);
      const inComment = await upload(asOwner, issueId, true);
      const inEdit = await upload(asOwner, issueId, true);
      const inText = await upload(asOwner, issueId, true);
      expect(await files(client.api, issueId)).toEqual([]);
      expect(await files(asOwner, issueId)).toHaveLength(4);

      await comment(asOwner, issueId, embed(inSecret), { internal: true });
      expect(await files(client.api, issueId)).toEqual([]);

      const open = await comment(asOwner, issueId, embed(inComment));
      expect(await files(client.api, issueId)).toEqual([inComment.id]);

      await asOwner.comments({ commentId: open.id }).patch({ body: embed(inEdit) });
      await onIssue(asOwner, issueId).patch({ description: embed(inText) });
      expect((await files(client.api, issueId)).sort()).toEqual(
        [inComment.id, inEdit.id, inText.id].sort(),
      );
    });

    it('stores a file an agent adds in a run of an internal comment as internal', async () => {
      const { asOwner, client, issueId, issue } = await setup();
      const { agent, apiKey } = (
        await createAgent(asOwner, 'MKT', { name: 'Helper', username: 'helper', kind: 'external' })
      ).data!;
      const add = async (work: { internal: boolean }, internal?: boolean) => {
        const runId = await enqueueAgentRun({
          agentId: agent.id,
          projectId: issue.projectId,
          issueId,
          sourceActivityId: null,
          prompt: 'Make a table',
          ...work,
        });
        const text = { contentType: 'text/plain', contentBase64: btoa('x') };
        const body = { filename: 'plan.txt', ...text, internal };
        const added = await actFor({ initiator: null, runId }, () =>
          onIssue(apiKeyApi(apiKey!), issueId).attachments.import.post(body),
        );
        return added.data!.id;
      };
      const hidden = await add({ internal: true });
      const open = [await add({ internal: true }, false), await add({ internal: false })];
      expect((await files(client.api, issueId)).sort()).toEqual(open.sort());
      expect(await files(asOwner, issueId)).toContain(hidden);
    });

    it('does not count for a client the internal comments a file is in', async () => {
      const { asOwner, client, issueId } = await setup();
      const open = await upload(asOwner, issueId);
      await comment(asOwner, issueId, embed(open), { internal: true });
      const counts = async (who: Api) =>
        (await onIssue(who, issueId).attachments.get()).data!.map((one) => one.commentCount);
      expect(await counts(asOwner)).toEqual([1]);
      expect(await counts(client.api)).toEqual([0]);
    });

    // Changes and deletes the files of others, and reads no internal comments.
    const addFileKeeper = async (asOwner: Api) => {
      const role = await createRole(asOwner, 'MKT', {
        name: 'Client with files',
        permissions: {
          work_items: { read: true },
          comments: { create: true },
          internal_comments: {},
          attachments: { create: true, edit: true, delete: true },
        },
      });
      return (await joinProject(asOwner, 'MKT', { roleId: role.data!.id })).api;
    };

    it('leaves a file a client deletes to the readers of the internal comment it is in', async () => {
      const { asOwner, issueId } = await setup();
      const client = await addFileKeeper(asOwner);
      const open = await upload(asOwner, issueId);
      await onIssue(asOwner, issueId).patch({ description: `Plan ${embed(open)}` });
      await comment(asOwner, issueId, embed(open), { internal: true });

      expect((await client.attachments({ publicId: open.id }).delete()).status).toBe(204);
      expect(await files(client, issueId)).toEqual([]);
      expect((await onIssue(client, issueId).get()).data!.description).not.toContain(open.id);

      // The address the client knows opens nothing, and the comment shows the file by its new one.
      const [kept] = await files(asOwner, issueId);
      const raw = async (publicId: string) =>
        (await asOwner.attachments({ publicId }).raw.get()).status;
      expect(await raw(open.id)).toBe(404);
      expect(await raw(kept)).toBe(200);
      const { items } = (await onIssue(asOwner, issueId).feed.get({ query: {} })).data!;
      expect(bodies(items)).toEqual([embed({ id: kept })]);
      expect((await asOwner.attachments({ publicId: kept }).delete()).status).toBe(409);
    });

    it('answers a client that an internal file is not there', async () => {
      const { asOwner, issueId } = await setup();
      const client = await addFileKeeper(asOwner);
      const hidden = client.attachments({ publicId: (await upload(asOwner, issueId, true)).id });
      const shown = client.attachments({ publicId: (await upload(asOwner, issueId)).id });

      expect((await hidden.put({ file: file('b.png') })).status).toBe(404);
      expect((await hidden.delete()).status).toBe(404);
      expect((await shown.put({ file: file('b.png') })).status).toBe(200);
      expect((await shown.delete()).status).toBe(204);
    });

    it('does not put an internal picture on the card of the board', async () => {
      const { asOwner, issueId } = await setup();
      const preview = async () =>
        (await inProject(asOwner).issues.board.get()).data!.issues[0].imagePreviewUrl;
      await upload(asOwner, issueId, true);
      expect(await preview()).toBeUndefined();

      const open = await upload(asOwner, issueId);
      expect(await preview()).toContain(open.id);
    });
  });
});
