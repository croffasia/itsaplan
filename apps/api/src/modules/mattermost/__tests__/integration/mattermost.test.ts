import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, workspaceMattermost } from '@repo/db';
import { authedApi, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { installMattermostPosts, removeMattermostPosts, settleMattermostPosts } from '../../post';

// A Mattermost server on localhost. The SSRF guard refuses loopback hosts under
// NODE_ENV=test, so each case runs as development.

const BOT_TOKEN = 'bot-token';
const PERSON_TOKEN = 'person-token';

function fakeMattermost() {
  const posts: { channel_id: string; message: string }[] = [];
  const users: Record<string, string> = {};
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname.replace(/^\/api\/v4/, '');
      const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
      if (token === PERSON_TOKEN && path === '/users/me')
        return Response.json({ id: 'u-person', username: 'ann', is_bot: false });
      if (token !== BOT_TOKEN) return Response.json({ message: 'Invalid token' }, { status: 401 });
      if (path === '/users/me')
        return Response.json({ id: 'u-bot', username: 'plan-bot', is_bot: true });
      if (path === '/users/u-bot/teams') return Response.json([{ id: 't1', display_name: 'Acme' }]);
      if (path === '/users/u-bot/teams/t1/channels')
        return Response.json([
          { id: 'c-dev', team_id: 't1', display_name: 'Dev', name: 'dev', type: 'O' },
          { id: 'c-dm', team_id: 't1', display_name: '', name: 'a__b', type: 'D' },
        ]);
      if (path === '/posts' && req.method === 'POST') {
        posts.push((await req.json()) as { channel_id: string; message: string });
        return Response.json({ id: `p${posts.length}` }, { status: 201 });
      }
      const byEmail = path.match(/^\/users\/email\/(.+)$/);
      if (byEmail) {
        const username = users[decodeURIComponent(byEmail[1]!)];
        return username
          ? Response.json({ id: `u-${username}`, username })
          : Response.json({ message: 'Not found' }, { status: 404 });
      }
      return Response.json({ message: 'Not found' }, { status: 404 });
    },
  });
  return {
    serverUrl: `http://127.0.0.1:${server.port}`,
    posts,
    users,
    stop: () => server.stop(true),
  };
}

describe('Mattermost', () => {
  const environment = { ...process.env };
  let fake: ReturnType<typeof fakeMattermost>;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    process.env.EDITION = 'pro';
    installMattermostPosts();
    fake = fakeMattermost();
  });

  afterEach(() => {
    removeMattermostPosts();
    fake.stop();
    process.env.NODE_ENV = environment.NODE_ENV;
    delete process.env.EDITION;
  });

  async function setup() {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const workspaceId = await ownWorkspaceId(asOwner);
    const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const mattermost = asOwner.workspaces({ workspaceId }).mattermost;
    return {
      owner,
      asOwner,
      workspaceId,
      mattermost,
      projectId: created.data!.id,
      columns: view.data!.columns,
    };
  }

  it('connects a bot, keeps the token out of every answer, and stores it encrypted', async () => {
    const { mattermost, workspaceId } = await setup();

    const connected = await mattermost.put({
      serverUrl: `${fake.serverUrl}/api/v4/`,
      token: BOT_TOKEN,
      matchByEmail: false,
    });
    expect(connected.status).toBe(200);
    expect(connected.data!.connection).toMatchObject({
      serverUrl: fake.serverUrl,
      botUsername: 'plan-bot',
      matchByEmail: false,
    });
    expect(JSON.stringify(connected.data)).not.toContain(BOT_TOKEN);

    const [row] = await db.select().from(workspaceMattermost);
    expect(row!.workspaceId).toBe(workspaceId);
    expect(row!.ciphertext).not.toContain(BOT_TOKEN);

    // The token can be left out to change only the matching.
    const changed = await mattermost.put({ serverUrl: fake.serverUrl, matchByEmail: true });
    expect(changed.data!.connection!.matchByEmail).toBe(true);
  });

  it('refuses a rejected token, a person, and a missing token', async () => {
    const { mattermost } = await setup();

    const rejected = await mattermost.put({
      serverUrl: fake.serverUrl,
      token: 'wrong',
      matchByEmail: false,
    });
    expect(rejected.status).toBe(400);
    expect(rejected.error!.value).toMatchObject({ error: 'Mattermost rejected the access token' });

    const person = await mattermost.put({
      serverUrl: fake.serverUrl,
      token: PERSON_TOKEN,
      matchByEmail: false,
    });
    expect(person.status).toBe(400);

    const missing = await mattermost.put({ serverUrl: fake.serverUrl, matchByEmail: false });
    expect(missing.status).toBe(400);
  });

  it("lists the bot's channels and links a project to one", async () => {
    const { mattermost, projectId } = await setup();
    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: false });

    const channels = await mattermost.channels.get();
    expect(channels.data).toEqual([{ id: 'c-dev', name: 'Acme / Dev' }]);

    const linked = await mattermost.links.post({
      projectId,
      channelId: 'c-dev',
      events: ['issue.created'],
    });
    expect(linked.status).toBe(201);
    expect(linked.data).toMatchObject({
      projectName: 'Marketing',
      channelName: 'Acme / Dev',
      events: ['issue.created'],
    });

    const again = await mattermost.links.post({
      projectId,
      channelId: 'c-dev',
      events: ['issue.created'],
    });
    expect(again.status).toBe(409);

    const notMember = await mattermost.links.post({
      projectId,
      channelId: 'c-other',
      events: ['issue.created'],
    });
    expect(notMember.status).toBe(400);

    const changed = await mattermost.links({ linkId: linked.data!.id }).patch({
      events: ['comment.created'],
    });
    expect(changed.data!.events).toEqual(['comment.created']);

    expect((await mattermost.links({ linkId: linked.data!.id }).delete()).status).toBe(204);
    expect((await mattermost.get()).data!.links).toEqual([]);
  });

  it('refuses a project of another workspace and a link before connecting', async () => {
    const { mattermost } = await setup();
    const other = authedApi((await signUpTestUser({ name: 'Other' })).cookie);
    const foreign = await createProject(other, { key: 'OTH', name: 'Other' });

    const early = await mattermost.channels.get();
    expect(early.status).toBe(409);

    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: false });
    const linked = await mattermost.links.post({
      projectId: foreign.data!.id,
      channelId: 'c-dev',
      events: ['issue.created'],
    });
    expect(linked.status).toBe(404);
  });

  it('posts the chosen events of a linked project, and mentions an assignee matched by email', async () => {
    const { mattermost, projectId, asOwner, owner, columns } = await setup();
    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: true });
    await mattermost.links.post({
      projectId,
      channelId: 'c-dev',
      events: ['issue.created', 'issue.assigned', 'issue.state_changed', 'issue.deleted'],
    });
    fake.users[owner.email] = 'owner.mm';

    const issue = await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: columns[0]!.id, title: 'Fix @channel [login](x)' });
    await asOwner.issues({ issueId: issue.data!.id }).patch({ assigneeUserId: owner.userId });
    await asOwner.issues({ issueId: issue.data!.id }).patch({ columnId: columns[1]!.id });
    await asOwner.issues({ issueId: issue.data!.id }).comments.post({ body: 'not linked' });
    await asOwner.issues({ issueId: issue.data!.id }).delete();
    await settleMattermostPosts();

    expect(fake.posts.map((post) => post.channel_id)).toEqual(['c-dev', 'c-dev', 'c-dev', 'c-dev']);
    const [created, assigned, moved, deleted] = fake.posts.map((post) => post.message);
    expect(deleted).toContain(':wastebasket: MKT-1');
    expect(created).toContain('MKT-1');
    expect(created).toContain('/issue/MKT-1');
    expect(created).toContain('@​channel');
    expect(created).toContain('\\[login\\]\\(x\\)');
    expect(created).toContain('by Owner');
    expect(assigned).toContain('assigned to @owner.mm');
    expect(moved).toContain(`moved to **${columns[1]!.name}**`);
  });

  it('posts nothing without the edition', async () => {
    const { mattermost, projectId, asOwner, columns } = await setup();
    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: false });
    await mattermost.links.post({ projectId, channelId: 'c-dev', events: ['issue.created'] });
    removeMattermostPosts();
    delete process.env.EDITION;

    expect((await mattermost.get()).status).toBe(404);
    await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: columns[0]!.id, title: 'Quiet' });
    await settleMattermostPosts();
    expect(fake.posts).toEqual([]);
  });

  it('lets an admin link channels but only the owner set the server', async () => {
    const { asOwner, workspaceId, mattermost, projectId } = await setup();
    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: false });
    const admin = await signUpTestUser({ name: 'Admin', team: false });
    const teamId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project.teamId;
    const invite = await asOwner
      .teams({ teamId })
      .invites.post({ email: admin.email, role: 'member' });
    await authedApi(admin.cookie).invites({ token: invite.data!.token }).accept.post();
    const added = await asOwner.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
    expect(added.status).toBe(201);
    const asAdmin = authedApi(admin.cookie).workspaces({ workspaceId }).mattermost;

    const linked = await asAdmin.links.post({
      projectId,
      channelId: 'c-dev',
      events: ['issue.created'],
    });
    expect(linked.status).toBe(201);
    const put = await asAdmin.put({ serverUrl: fake.serverUrl, matchByEmail: true });
    expect(put.status).toBe(403);
    expect((await asAdmin.delete()).status).toBe(403);

    const outsider = authedApi((await signUpTestUser({ name: 'Outsider' })).cookie);
    expect((await outsider.workspaces({ workspaceId }).mattermost.get()).status).toBe(404);
  });

  it('drops the links when the server changes or is disconnected', async () => {
    const { mattermost, projectId } = await setup();
    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: false });
    await mattermost.links.post({ projectId, channelId: 'c-dev', events: ['issue.created'] });

    const second = fakeMattermost();
    try {
      await mattermost.put({ serverUrl: second.serverUrl, token: BOT_TOKEN, matchByEmail: false });
      expect((await mattermost.get()).data!.links).toEqual([]);
    } finally {
      second.stop();
    }

    await mattermost.links.post({ projectId, channelId: 'c-dev', events: ['issue.created'] });
    expect((await mattermost.delete()).status).toBe(204);
    const after = await mattermost.get();
    expect(after.data).toMatchObject({ connection: null, links: [] });
  });

  it('posts through the instance server for a workspace without its own', async () => {
    const { mattermost, projectId, asOwner, columns } = await setup();
    const god = asOwner.god.mattermost;

    const set = await god.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, matchByEmail: false });
    expect(set.data).toMatchObject({ serverUrl: fake.serverUrl, botUsername: 'plan-bot' });
    expect(JSON.stringify(set.data)).not.toContain(BOT_TOKEN);

    const settings = await mattermost.get();
    expect(settings.data).toMatchObject({
      connection: null,
      instance: { serverUrl: fake.serverUrl, botUsername: 'plan-bot' },
    });
    await mattermost.links.post({ projectId, channelId: 'c-dev', events: ['issue.created'] });
    await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: columns[0]!.id, title: 'Shared server' });
    await settleMattermostPosts();
    expect(fake.posts).toHaveLength(1);

    expect((await god.delete()).status).toBe(204);
    expect((await mattermost.get()).data).toMatchObject({ instance: null, links: [] });
  });

  it('keeps the instance server to god', async () => {
    await signUpTestUser({ name: 'God' });
    const plain = authedApi((await signUpTestUser({ name: 'Plain' })).cookie);
    expect((await plain.god.mattermost.get()).status).toBe(403);
    expect(
      (
        await plain.god.mattermost.put({
          serverUrl: fake.serverUrl,
          token: BOT_TOKEN,
          matchByEmail: false,
        })
      ).status,
    ).toBe(403);
  });
});
