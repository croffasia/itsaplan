import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  agentRun,
  db,
  mattermostAgentBot,
  mattermostAgentRun,
  workspaceMattermost,
} from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { enqueueAgentRun, markRunSuccess } from '#modules/agents/core/run-queue';
import { getProjectByRef } from '#modules/projects/service';
import { getAgentById, getInternalAgentApiKey } from '#modules/agents/core/service';
import { buildRouteTools } from '#modules/agents/core/runtime/tools/route-tools';
import {
  agentBotById,
  disableRetired,
  installAgentBots,
  listAgentBots,
  removeAgentBots,
} from '../../agent-bots';
import { handlePost, installAgentChat, postMissedAnswers, removeAgentChat } from '../../agent-chat';
import { catchUp } from '../../agent-listener';

// Agents as Mattermost bots, against a fake server: a bot per agent, made and renamed with
// it, and a message to the bot that becomes a run for the person who wrote it.

const BOT_TOKEN = 'bot-token';
const ADMIN_TOKEN = 'admin-token';

interface FakePost {
  id: string;
  channel_id: string;
  root_id: string;
  user_id: string;
  message: string;
  create_at: number;
}

function fakeMattermost() {
  const bots = new Map<string, { username: string; display_name: string; delete_at: number }>();
  const people = new Map<string, { email: string; username: string }>();
  const posts = new Map<string, FakePost>();
  // Paths that answer 500, to stand for a server that is down for a moment.
  const failing = new Set<string>();
  let seq = 0;
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname.replace(/^\/api\/v4/, '');
      if ([...failing].some((prefix) => path.startsWith(prefix)))
        return Response.json({ message: 'down' }, { status: 500 });
      if (path === '/users/me/channels')
        return Response.json([
          { id: 'c-dev', type: 'O' },
          { id: 'c-dm', type: 'D' },
        ]);
      const since = path.match(/^\/channels\/([^/]+)\/posts$/);
      if (since) {
        const from = Number(new URL(req.url).searchParams.get('since'));
        const list = [...posts.values()].filter(
          (p) => p.channel_id === since[1] && p.create_at >= from,
        );
        return Response.json({ posts: Object.fromEntries(list.map((p) => [p.id, p])) });
      }
      const json = async () => (await req.json()) as Record<string, string>;
      const admin = req.headers.get('authorization') === `Bearer ${ADMIN_TOKEN}`;
      if (path === '/users/me')
        return admin
          ? Response.json({ id: 'u-admin', username: 'sysadmin', is_bot: false })
          : Response.json({ id: 'u-bot', username: 'plan-bot', is_bot: true });
      // Like Mattermost, no bot may make or change a bot account.
      if (/^\/(bots|users\/[^/]+\/tokens)/.test(path) && !admin)
        return Response.json(
          { message: 'You do not have the appropriate permissions.' },
          { status: 403 },
        );
      if (path === '/users/u-bot/teams') return Response.json([{ id: 't1', display_name: 'Acme' }]);
      if (path === '/bots' && req.method === 'POST') {
        const body = await json();
        const id = `b-${body.username}`;
        bots.set(id, { username: body.username!, display_name: body.display_name!, delete_at: 0 });
        return Response.json({ user_id: id, ...bots.get(id) }, { status: 201 });
      }
      const bot = path.match(/^\/bots\/([^/]+)(\/disable|\/enable)?$/);
      if (bot) {
        const row = bots.get(bot[1]!)!;
        if (bot[2] === '/disable') row.delete_at = 1;
        else if (bot[2] === '/enable') row.delete_at = 0;
        else Object.assign(row, await json());
        return Response.json({ user_id: bot[1], ...row });
      }
      if (/^\/users\/[^/]+\/tokens$/.test(path)) return Response.json({ token: 'agent-token' });
      if (/^\/teams\/[^/]+\/members$/.test(path)) return Response.json({});
      const byName = path.match(/^\/users\/username\/(.+)$/);
      if (byName) {
        const name = decodeURIComponent(byName[1]!);
        const taken = [...bots.values(), ...people.values()].some((u) => u.username === name);
        return taken
          ? Response.json({ id: 'x', username: name })
          : new Response('{}', { status: 404 });
      }
      const userPath = path.match(/^\/users\/([^/]+)$/);
      if (userPath) {
        const person = people.get(userPath[1]!);
        if (person) return Response.json({ id: userPath[1], ...person });
        const b = bots.get(userPath[1]!);
        return Response.json({ id: userPath[1], username: b?.username, is_bot: true });
      }
      if (path === '/posts' && req.method === 'POST') {
        const body = await json();
        const post = {
          id: `p${++seq}`,
          channel_id: body.channel_id!,
          root_id: body.root_id ?? '',
          user_id: 'agent',
          message: body.message!,
          create_at: Date.now() + seq,
        };
        posts.set(post.id, post);
        return Response.json(post, { status: 201 });
      }
      const patch = path.match(/^\/posts\/([^/]+)\/patch$/);
      if (patch) {
        const post = posts.get(patch[1]!)!;
        post.message = (await json()).message!;
        return Response.json(post);
      }
      const thread = path.match(/^\/posts\/([^/]+)\/thread$/);
      if (thread) {
        const list = [...posts.values()].filter(
          (p) => p.id === thread[1] || p.root_id === thread[1],
        );
        return Response.json({
          order: list.map((p) => p.id),
          posts: Object.fromEntries(list.map((p) => [p.id, p])),
        });
      }
      return Response.json({ message: 'Not found' }, { status: 404 });
    },
  });
  const say = (userId: string, message: string, rootId = '', channelId = 'c-dev') => {
    const post = {
      id: `p${++seq}`,
      channel_id: channelId,
      root_id: rootId,
      user_id: userId,
      message,
      create_at: Date.now() + seq,
    };
    posts.set(post.id, post);
    return post;
  };
  return {
    serverUrl: `http://127.0.0.1:${server.port}`,
    bots,
    people,
    posts,
    failing,
    say,
    stop: () => server.stop(true),
  };
}

describe('Mattermost agents', () => {
  const environment = { ...process.env };
  let fake: ReturnType<typeof fakeMattermost>;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    process.env.EDITION = 'pro';
    installAgentBots();
    installAgentChat(agentBotById);
    fake = fakeMattermost();
  });

  afterEach(() => {
    removeAgentBots();
    removeAgentChat();
    fake.stop();
    process.env.NODE_ENV = environment.NODE_ENV;
    delete process.env.EDITION;
  });

  async function setup(matchByEmail = true, adminToken: string | null = ADMIN_TOKEN) {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const workspaceId = await ownWorkspaceId(asOwner);
    await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const mattermost = asOwner.workspaces({ workspaceId }).mattermost;
    await mattermost.put({ serverUrl: fake.serverUrl, token: BOT_TOKEN, adminToken, matchByEmail });
    const agent = (
      await createAgent(asOwner, 'MKT', {
        name: 'Triage Bot',
        username: 'triage',
        kind: 'internal',
        tools: ['create_issue'],
      })
    ).data!.agent;
    const [bot] = await listAgentBots(workspaceId);
    fake.people.set('mm-owner', { email: owner.email, username: 'owner' });
    return { owner, asOwner, workspaceId, mattermost, agent, bot: bot! };
  }

  it('makes a bot for an agent, renames it with the agent, and disables it on delete', async () => {
    const { asOwner, agent, bot } = await setup();
    expect(bot).toMatchObject({ agentId: agent.id, botUsername: 'triage' });
    expect(fake.bots.get(bot.botUserId)).toMatchObject({ display_name: 'Triage Bot' });
    const [row] = await db.select().from(mattermostAgentBot);
    expect(row!.ciphertext).not.toContain('agent-token');

    const teamId = (await asOwner.projects.get()).data![0]!.teamId;
    await asOwner.teams({ teamId })['ai-agents']({ agentId: agent.id }).patch({ name: 'Sorter' });
    expect(fake.bots.get(bot.botUserId)!.display_name).toBe('Sorter');

    await asOwner.teams({ teamId })['ai-agents']({ agentId: agent.id }).delete();
    expect(fake.bots.get(bot.botUserId)!.delete_at).toBe(1);
    expect(await db.select().from(mattermostAgentBot)).toHaveLength(0);
  });

  it('makes the bots only with an admin token of a person, kept encrypted', async () => {
    const { mattermost, workspaceId } = await setup(true, null);
    expect(await listAgentBots(workspaceId)).toHaveLength(0);

    const asBot = await mattermost.put({
      serverUrl: fake.serverUrl,
      adminToken: BOT_TOKEN,
      matchByEmail: true,
    });
    expect(asBot.status).toBe(400);

    const saved = await mattermost.put({
      serverUrl: fake.serverUrl,
      adminToken: ADMIN_TOKEN,
      matchByEmail: true,
    });
    expect(saved.data!.connection).toMatchObject({ adminUsername: 'sysadmin' });
    expect(await listAgentBots(workspaceId)).toHaveLength(1);
    const [row] = await db.select().from(workspaceMattermost);
    expect(row!.adminCiphertext).not.toContain(ADMIN_TOKEN);

    // Saving the connection again keeps the stored admin token; null removes it.
    await mattermost.put({ serverUrl: fake.serverUrl, matchByEmail: true });
    expect((await mattermost.get()).data!.connection).toMatchObject({ adminUsername: 'sysadmin' });
    await mattermost.put({ serverUrl: fake.serverUrl, adminToken: null, matchByEmail: true });
    expect((await mattermost.get()).data!.connection).toMatchObject({ adminUsername: null });
  });

  it('gives a bot another username when the agent username is taken', async () => {
    fake.people.set('mm-x', { email: 'x@example.com', username: 'triage' });
    const { bot } = await setup();
    expect(bot.botUsername).toBe('triage-agent');
  });

  it('turns a message into a run for the person and posts the answer in the thread', async () => {
    const { owner, bot } = await setup();
    const post = fake.say('mm-owner', '@triage file a bug for the login page');
    await handlePost(bot, { post, direct: false });

    const [run] = await db.select().from(agentRun);
    expect(run).toMatchObject({
      trigger: 'chat_channel',
      requestedByUserId: owner.userId,
      threadId: `mattermost:${bot.id}:${post.id}:${owner.userId}:${run!.projectId}`,
      continuesThread: true,
    });
    expect(run!.prompt).toContain('@owner: @triage file a bug for the login page');
    const pending = [...fake.posts.values()].find((p) => p.root_id === post.id)!;
    expect(pending.message).toContain('Working on it in MKT');

    await markRunSuccess(run!.id, 'Filed MKT-1.', null);
    expect(fake.posts.get(pending.id)!.message).toBe('Filed MKT-1.');
  });

  it('refuses a person with no account, and everyone while matching is off', async () => {
    const { bot, mattermost } = await setup();
    fake.people.set('mm-stranger', { email: 'stranger@example.com', username: 'stranger' });
    const post = fake.say('mm-stranger', '@triage hi');
    await handlePost(bot, { post, direct: true });
    expect([...fake.posts.values()].at(-1)!.message).toContain('could not find an account');

    await mattermost.put({ serverUrl: fake.serverUrl, matchByEmail: false });
    const own = fake.say('mm-owner', '@triage hi');
    await handlePost(bot, { post: own, direct: true });
    expect([...fake.posts.values()].at(-1)!.message).toContain('turned off');
    expect(await db.select().from(agentRun)).toHaveLength(0);
  });

  it('asks which project when the person and the agent share several, then keeps it', async () => {
    const { asOwner, bot, agent } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const teamId = (await asOwner.projects.get()).data![0]!.teamId;
    const projects = (await asOwner.projects.get()).data!.map((p) => p.id);
    await asOwner
      .teams({ teamId })
      ['ai-agents']({ agentId: agent.id })
      .patch({ projectIds: projects });

    const post = fake.say('mm-owner', '@triage what is open?');
    await handlePost(bot, { post, direct: false });
    expect([...fake.posts.values()].at(-1)!.message).toContain('MKT, OPS');
    expect(await db.select().from(agentRun)).toHaveLength(0);

    await handlePost(bot, { post: fake.say('mm-owner', 'ops', post.id), direct: false });
    await handlePost(bot, {
      post: fake.say('mm-owner', '@triage and now?', post.id),
      direct: false,
    });
    const runs = await db.select().from(agentRun);
    expect(runs).toHaveLength(2);
    expect(runs.every((run) => run.prompt.includes('project OPS'))).toBe(true);
  });

  it('does not let the agent do what the person may not', async () => {
    const { asOwner, bot } = await setup();
    const reader = await createRole(asOwner, 'MKT', {
      name: 'Reader',
      permissions: { work_items: { read: true } },
    });
    const asReader = await addProjectMember(asOwner, 'MKT', reader.data!.id);
    const me = (await asReader.me.get()).data!;
    if (!me.authenticated) throw new Error('The reader is not signed in');
    fake.people.set('mm-reader', { email: me.user.email, username: 'reader' });
    await handlePost(bot, { post: fake.say('mm-reader', '@triage file a bug'), direct: false });
    const [run] = await db.select().from(agentRun).where(eq(agentRun.trigger, 'chat_channel'));
    // A run another agent queues for the chat run keeps its initiator and is held to it too.
    const child = await enqueueAgentRun({
      agentId: bot.agentId,
      projectId: run!.projectId,
      issueId: null,
      sourceActivityId: null,
      requestedByUserId: run!.requestedByUserId,
      parentRunId: run!.id,
      prompt: 'delegated',
    });

    const project = (await getProjectByRef('MKT', ''))!;
    const agent = (await getAgentById(bot.agentId, project.teamId))!;
    const columnId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns[0]!.id;
    for (const runId of [run!.id, child]) {
      const tools = buildRouteTools(project, await getInternalAgentApiKey(agent), agent.tools, {
        initiator: run!.requestedByUserId,
        runId,
      });
      const result = await tools.create_issue!.execute!(
        { columnId, title: 'From chat' } as never,
        {} as never,
      );
      expect(result).toMatchObject({
        error: 'The person you work for may not create work_items in this project',
      });
    }
  });

  it('posts an answer again when the server was down as the run ended', async () => {
    const { bot } = await setup();
    const post = fake.say('mm-owner', '@triage sum up');
    await handlePost(bot, { post, direct: false });
    const [run] = await db.select().from(agentRun);
    const pending = [...fake.posts.values()].find((p) => p.root_id === post.id)!;

    fake.failing.add('/posts/');
    await markRunSuccess(run!.id, 'All good.', null);
    expect(fake.posts.get(pending.id)!.message).toContain('Working on it');

    fake.failing.clear();
    await postMissedAnswers();
    expect(fake.posts.get(pending.id)!.message).toBe('All good.');
    const [row] = await db.select().from(mattermostAgentRun);
    expect(row!.answeredAt).not.toBeNull();
  });

  it('says when it fails to take a post on, and takes each post on once', async () => {
    const { bot } = await setup();
    const post = fake.say('mm-owner', '@triage file a bug');
    fake.failing.add('/posts/'); // the thread cannot be read
    await handlePost(bot, { post, direct: false });
    const replies = () => [...fake.posts.values()].filter((p) => p.root_id === post.id);
    expect(replies()).toHaveLength(1);
    expect(replies()[0]!.message).toContain('Something went wrong');

    fake.failing.clear();
    await handlePost(bot, { post, direct: false });
    expect(replies()).toHaveLength(1);
    expect(await db.select().from(agentRun)).toHaveLength(0);
  });

  it('disables the bot of a deleted agent once the server answers again', async () => {
    const { asOwner, agent, bot } = await setup();
    const teamId = (await asOwner.projects.get()).data![0]!.teamId;
    fake.failing.add('/bots/');
    await asOwner.teams({ teamId })['ai-agents']({ agentId: agent.id }).delete();
    expect(fake.bots.get(bot.botUserId)!.delete_at).toBe(0);
    expect(await db.select().from(mattermostAgentBot)).toHaveLength(1);
    expect(await listAgentBots()).toHaveLength(0);

    fake.failing.clear();
    await disableRetired();
    expect(fake.bots.get(bot.botUserId)!.delete_at).toBe(1);
    expect(await db.select().from(mattermostAgentBot)).toHaveLength(0);
  });

  it('reads the direct messages and mentions it missed while no socket was open', async () => {
    const { bot } = await setup();
    const openedAt = new Date();
    const dm = fake.say('mm-owner', 'how is HUB?', '', 'c-dm');
    fake.say('mm-owner', 'lunch at noon?');
    const mention = fake.say('mm-owner', 'hey @triage, file it');
    fake.say('mm-owner', 'hey @triage-other');

    await catchUp({ ...bot, heardUntil: new Date(openedAt.getTime() - 5_000) }, openedAt);
    const roots = (await db.select().from(agentRun)).map((run) => run.threadId!.split(':')[2]);
    expect(roots.sort()).toEqual([dm.id, mention.id].sort());
    const [row] = await db.select().from(mattermostAgentBot);
    expect(row!.heardUntil).toEqual(openedAt);

    await catchUp({ ...bot, heardUntil: new Date(openedAt.getTime() - 5_000) }, openedAt);
    expect(await db.select().from(agentRun)).toHaveLength(2);
  });
});
