import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { encryptSecret } from '@repo/crypto';
import { db, gitManagedRepository, gitProviderConnection } from '@repo/db';
import { app } from '../../../../app';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { appKeyPair, isValidAppJwt } from '../helpers';

// Issue import, issue state push and attachment copies on a GitHub App team connection,
// against a GitHub served on localhost. The SSRF guard refuses http and loopback hosts
// under NODE_ENV=test, so each case runs as development.

const APP_ID = '4242';
const PREFIX = '/api/v3';
let installations = 5000;

const keys = appKeyPair();

interface FakeIssue {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  labels: string[];
}

const repository = {
  id: 1,
  full_name: 'acme/site',
  html_url: 'https://git.example/acme/site',
  private: true,
  default_branch: 'main',
  permissions: { admin: false, push: true },
};

interface Hook {
  id: number;
  url: string;
  secret: string;
}

function fakeGithub() {
  const installationId = String(++installations);
  const token = `ghs_${installationId}`;
  const hooks = new Map<number, Hook>();
  const issues: FakeIssue[] = [];
  const privateFiles = new Set<string>();
  const stateChanges: { number: number; state: string; reason?: string }[] = [];
  const requests: { method: string; path: string; authorization: string | null }[] = [];
  let nextHookId = 1;
  let mints = 0;
  let mintOutage: number | null = null;

  const showHook = (hook: Hook) => ({
    id: hook.id,
    config: { url: hook.url },
  });
  const readHook = (body: Record<string, unknown>) => {
    const config = body.config as Record<string, string>;
    return { url: config.url!, secret: config.secret! };
  };
  const renderedHtml = (origin: string) =>
    [...privateFiles]
      .map(
        (id) =>
          `<a href="${origin}/signed/7-${id}.png?jwt=ok"><img src="${origin}/signed/7-${id}.png?jwt=ok"></a>`,
      )
      .join('');
  const githubIssue = (issue: FakeIssue) => ({
    number: issue.number,
    title: issue.title,
    body: issue.body,
    html_url: `https://git.example/acme/site/issues/${issue.number}`,
    state: issue.state,
    labels: issue.labels.map((name) => ({ name })),
    user: { login: 'contributor' },
    comments: 0,
  });

  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const rawPath = url.pathname;
      const path = rawPath.startsWith(PREFIX) ? rawPath.slice(PREFIX.length) : rawPath;
      const authorization = req.headers.get('authorization');
      requests.push({ method: req.method, path, authorization });

      if (path.startsWith('/app/')) {
        if (!isValidAppJwt(authorization, APP_ID, keys.publicKey))
          return Response.json({ message: 'Bad credentials' }, { status: 401 });
        const installation = `/app/installations/${installationId}`;
        if (path === installation && req.method === 'GET')
          return Response.json({ id: Number(installationId), account: { login: 'acme' } });
        if (path === `${installation}/access_tokens` && req.method === 'POST') {
          mints += 1;
          if (mintOutage) return Response.json({ message: 'Server Error' }, { status: mintOutage });
          return Response.json(
            { token, expires_at: new Date(Date.now() + 3600_000).toISOString() },
            { status: 201 },
          );
        }
        return Response.json({ message: 'Not Found' }, { status: 404 });
      }

      const asset = path.match(/^\/user-attachments\/assets\/([0-9a-f-]+)$/);
      if (asset && req.method === 'GET') {
        if (privateFiles.has(asset[1]!)) return new Response(null, { status: 404 });
        return new Response(null, {
          status: 302,
          headers: { location: `/storage/${asset[1]}.gif` },
        });
      }
      if (path.startsWith('/storage/') && req.method === 'GET')
        return new Response('GIF89a', { headers: { 'content-type': 'image/gif' } });
      const signed = path.match(/^\/signed\/7-([0-9a-f-]+)\.png$/);
      if (
        signed &&
        url.searchParams.get('jwt') === 'ok' &&
        privateFiles.has(signed[1]!) &&
        req.method === 'GET'
      )
        return new Response('PNG', { headers: { 'content-type': 'image/png' } });

      if (authorization !== `Bearer ${token}`)
        return Response.json({ message: 'Bad credentials' }, { status: 401 });

      if (path === '/installation/repositories')
        return Response.json({ total_count: 1, repositories: [repository] });
      if (path === '/repositories/1') return Response.json(repository);
      if (path === '/user') return Response.json({ id: 1001, login: 'acme' });
      const hooksPath = '/repos/acme/site/hooks';
      if (path === hooksPath && req.method === 'GET')
        return Response.json([...hooks.values()].map(showHook));
      if (path === hooksPath && req.method === 'POST') {
        const hook = {
          id: nextHookId++,
          ...readHook((await req.json()) as Record<string, unknown>),
        };
        hooks.set(hook.id, hook);
        return Response.json(showHook(hook), { status: 201 });
      }
      if (/^\/repos\/[^/]+\/[^/]+\/hooks\/\d+$/.test(path) && req.method === 'DELETE')
        return new Response(null, { status: 204 });
      const hook = path.match(/^\/repos\/acme\/site\/hooks\/(\d+)$/);
      if (hook && req.method === 'PATCH') {
        const stored = {
          id: Number(hook[1]),
          ...readHook((await req.json()) as Record<string, unknown>),
        };
        hooks.set(stored.id, stored);
        return Response.json(showHook(stored));
      }
      if (path === '/repos/acme/site/issues' && req.method === 'GET') {
        const page = Number(url.searchParams.get('page') ?? 1);
        const perPage = Number(url.searchParams.get('per_page') ?? 50);
        const open = issues.filter((issue) => issue.state === 'open');
        return Response.json(
          open.slice((page - 1) * perPage, page * perPage).map((issue) => githubIssue(issue)),
        );
      }
      const issue = path.match(/^\/repos\/acme\/site\/issues\/(\d+)$/);
      if (issue && req.method === 'GET')
        return Response.json({ id: Number(issue[1]), body_html: renderedHtml(url.origin) });
      if (issue && req.method === 'PATCH') {
        const body = (await req.json()) as { state: string; state_reason?: string };
        stateChanges.push({
          number: Number(issue[1]),
          state: body.state,
          reason: body.state_reason,
        });
        return Response.json({ number: Number(issue[1]), state: body.state });
      }
      return Response.json({ message: 'Not Found' }, { status: 404 });
    },
  });

  return {
    baseUrl: `http://127.0.0.1:${server.port}`,
    installationId,
    token,
    issues,
    privateFiles,
    stateChanges,
    requests,
    mints: () => mints,
    failMints: (status: number) => {
      mintOutage = status;
    },
    stop: () => server.stop(true),
  };
}

type Fake = ReturnType<typeof fakeGithub>;

function expectInstallationToken(fake: Fake) {
  const apiCalls = fake.requests.filter(
    (call) =>
      !call.path.startsWith('/app/') &&
      !call.path.startsWith('/user-attachments/') &&
      !call.path.startsWith('/storage/') &&
      !call.path.startsWith('/signed/'),
  );
  expect(apiCalls.length).toBeGreaterThan(0);
  for (const call of apiCalls) expect(call.authorization).toBe(`Bearer ${fake.token}`);
  for (const call of fake.requests) expect(call.authorization ?? '').not.toContain('PRIVATE KEY');
}

interface Setup {
  asOwner: Api;
  webhookId: string;
  secret: string;
  repositoryId: number;
  columns: { id: number; stateType: string; name: string }[];
}

async function setup(fake: Fake): Promise<Setup> {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const connection = await asOwner
    .teams({ teamId: created.data!.teamId })
    .settings.git.connections['github-app'].post({
      baseUrl: fake.baseUrl,
      appId: APP_ID,
      installationId: fake.installationId,
      privateKey: keys.privateKey,
    });
  expect(connection.status).toBe(201);
  const connected = await asOwner
    .projects({ projectKey: 'MKT' })
    .settings.git.connections({ connectionId: connection.data!.id })
    .repositories.post({ externalIds: ['1'] });
  expect(connected.status).toBe(200);
  const settings = (await asOwner.projects({ projectKey: 'MKT' }).settings.git.get()).data!;
  await asOwner.projects({ projectKey: 'MKT' }).settings.git.patch({ enabled: true });
  const view = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
  return {
    asOwner,
    webhookId: settings.webhookId,
    secret: settings.secret,
    repositoryId: connected.data!.repositories[0]!.id,
    columns: view.columns,
  };
}

function repositoryApi(s: Setup) {
  return s.asOwner.projects({ projectKey: 'MKT' }).settings.git.repositories({
    repositoryId: s.repositoryId,
  });
}

async function deliver(s: Setup, event: string, payload: unknown) {
  const body = JSON.stringify(payload);
  const res = await app.handle(
    new Request(`http://localhost/webhooks/git/${s.webhookId}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': event,
        'x-hub-signature-256': `sha256=${createHmac('sha256', s.secret).update(body).digest('hex')}`,
        'x-github-delivery': crypto.randomUUID(),
      },
      body,
    }),
  );
  if (!res.ok) throw new Error(`webhook delivery answered HTTP ${res.status}`);
  return (await res.json()) as { handled: string };
}

function issueEvent(issue: FakeIssue) {
  return {
    action: 'opened',
    issue: {
      number: issue.number,
      title: issue.title,
      body: issue.body,
      html_url: `https://git.example/acme/site/issues/${issue.number}`,
      state: issue.state,
      labels: issue.labels.map((name) => ({ name })),
      user: { login: 'contributor' },
      comments: 0,
    },
    repository: { full_name: 'acme/site' },
  };
}

async function boardIssues(asOwner: Api) {
  return (await asOwner.projects({ projectKey: 'MKT' }).issues.get({ query: { limit: 500 } }))
    .data!;
}

const opened: FakeIssue = {
  number: 7,
  title: 'Crash on start',
  body: 'Steps to reproduce',
  state: 'open',
  labels: [],
};

describe('GitHub App connection sync', () => {
  const environment = { ...process.env };
  let fake: Fake;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
  });

  afterEach(() => {
    fake?.stop();
    process.env.NODE_ENV = environment.NODE_ENV;
  });

  it('imports repository issues with the installation token', async () => {
    fake = fakeGithub();
    const s = await setup(fake);
    await repositoryApi(s).patch({ issueSync: 'one_way' });
    fake.issues.push(opened);

    const imported = await repositoryApi(s).issues.import.post({});

    expect(imported.status).toBe(200);
    expect(imported.data).toMatchObject({ created: 1, skipped: 0 });
    expect(await boardIssues(s.asOwner)).toMatchObject([{ title: 'Crash on start' }]);
    expect(
      fake.requests.some(
        (call) =>
          call.path === '/repos/acme/site/issues' && call.authorization === `Bearer ${fake.token}`,
      ),
    ).toBe(true);
    expectInstallationToken(fake);
  });

  it('updates the repository issue state with the installation token', async () => {
    fake = fakeGithub();
    const s = await setup(fake);
    await repositoryApi(s).patch({ issueSync: 'one_way' });
    await deliver(s, 'issues', issueEvent(opened));
    const [created] = await boardIssues(s.asOwner);
    const done = s.columns.find((column) => column.stateType === 'completed')!;

    await s.asOwner.issues({ issueId: created!.id }).patch({ columnId: done.id });

    expect(fake.stateChanges).toEqual([{ number: 7, state: 'closed', reason: 'completed' }]);
    expect(
      fake.requests.some(
        (call) =>
          call.method === 'PATCH' &&
          call.path === '/repos/acme/site/issues/7' &&
          call.authorization === `Bearer ${fake.token}`,
      ),
    ).toBe(true);
    expectInstallationToken(fake);
  });

  it('copies embedded files from the repository with the installation token', async () => {
    fake = fakeGithub();
    const s = await setup(fake);
    await repositoryApi(s).patch({ issueSync: 'two_way' });
    const shot = 'aaaaaaaa-1111-4111-8111-111111111111';
    fake.privateFiles.add(shot);
    const body = `![shot](${fake.baseUrl}/user-attachments/assets/${shot})`;

    expect(await deliver(s, 'issues', issueEvent({ ...opened, body }))).toMatchObject({
      handled: 'issue',
    });

    const [created] = await boardIssues(s.asOwner);
    const issueApi = s.asOwner.issues({ issueId: created!.id });
    const attachments = (await issueApi.attachments.get()).data!;
    expect(attachments).toMatchObject([{ filename: 'shot.png', contentType: 'image/png' }]);
    expect((await issueApi.get()).data!.description).toMatch(
      /^!\[shot\]\(\/media\/attachments\/[0-9a-f-]{36}\/raw\)$/,
    );
    expect(
      fake.requests.some(
        (call) =>
          call.method === 'GET' &&
          call.path === '/repos/acme/site/issues/7' &&
          call.authorization === `Bearer ${fake.token}`,
      ),
    ).toBe(true);
    expectInstallationToken(fake);
  });

  it('mints one installation token when it disconnects an App connection with several repositories', async () => {
    fake = fakeGithub();
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const teamId = created.data!.teamId;
    const [connection] = await db
      .insert(gitProviderConnection)
      .values({
        teamId,
        provider: 'github',
        baseUrl: fake.baseUrl,
        accountLogin: 'acme',
        authType: 'github_app',
        appId: APP_ID,
        installationId: fake.installationId,
        ...encryptSecret(keys.privateKey),
      })
      .returning({ id: gitProviderConnection.id });
    const view = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
    for (const [externalId, fullName] of [
      ['1', 'acme/site'],
      ['2', 'acme/api'],
      ['3', 'acme/web'],
    ] as const) {
      await db.insert(gitManagedRepository).values({
        projectId: view.project.id,
        connectionId: connection!.id,
        externalId,
        fullName,
        webUrl: `https://git.example/${fullName}`,
        webhookExternalId: externalId,
      });
    }

    const removed = await asOwner
      .teams({ teamId })
      .settings.git.connections({ connectionId: connection!.id })
      .delete();

    expect(removed.status).toBe(204);
    const listed = await asOwner.teams({ teamId }).settings.git.connections.get();
    expect(listed.data).toEqual([]);
    expect(
      fake.requests
        .filter((call) => call.method === 'DELETE')
        .map((call) => call.path)
        .sort(),
    ).toEqual(['/repos/acme/api/hooks/2', '/repos/acme/site/hooks/1', '/repos/acme/web/hooks/3']);
    expect(fake.mints()).toBe(1);
  });

  it('refuses an unknown connection auth type without using its ciphertext as a token', async () => {
    fake = fakeGithub();
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const encrypted = encryptSecret('leaked-token');
    const [connection] = await db
      .insert(gitProviderConnection)
      .values({
        teamId: created.data!.teamId,
        provider: 'github',
        baseUrl: fake.baseUrl,
        accountLogin: 'acme',
        authType: 'unknown',
        ...encrypted,
      })
      .returning({ id: gitProviderConnection.id });

    const response = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections({ connectionId: connection!.id })
      .repositories.get({ query: {} });

    expect(response.status).toBe(500);
    expect(response.error?.value).toMatchObject({
      error: 'Unknown Git connection auth type',
    });
    expect(fake.requests).toEqual([]);
  });

  it('keeps the links in a repository comment when the installation token cannot be minted', async () => {
    fake = fakeGithub();
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const projectApi = asOwner.projects({ projectKey: 'MKT' });
    const settings = (await projectApi.settings.git.get()).data!;
    await projectApi.settings.git.patch({ enabled: true });
    const view = (await projectApi.get()).data!;
    const [connection] = await db
      .insert(gitProviderConnection)
      .values({
        teamId: created.data!.teamId,
        provider: 'github',
        baseUrl: fake.baseUrl,
        accountLogin: 'acme',
        authType: 'github_app',
        appId: APP_ID,
        installationId: fake.installationId,
        ...encryptSecret(keys.privateKey),
      })
      .returning({ id: gitProviderConnection.id });
    const [repository] = await db
      .insert(gitManagedRepository)
      .values({
        projectId: view.project.id,
        connectionId: connection!.id,
        externalId: '1',
        fullName: 'acme/site',
        webUrl: 'https://git.example/acme/site',
        webhookExternalId: '1',
        issueSync: 'two_way',
        issueComments: true,
      })
      .returning({ id: gitManagedRepository.id });
    const s: Setup = {
      asOwner,
      webhookId: settings.webhookId,
      secret: settings.secret,
      repositoryId: repository!.id,
      columns: view.columns,
    };
    expect(await deliver(s, 'issues', issueEvent(opened))).toMatchObject({ handled: 'issue' });
    const shot = 'aaaaaaaa-1111-4111-8111-111111111111';
    const body = `![shot](${fake.baseUrl}/user-attachments/assets/${shot})`;
    fake.failMints(503);

    expect(
      await deliver(s, 'issue_comment', {
        action: 'created',
        issue: { ...issueEvent(opened).issue, comments: 1 },
        comment: { id: 61, body, user: { login: 'reviewer' } },
        repository: { full_name: 'acme/site' },
      }),
    ).toMatchObject({ handled: 'comment' });

    const [linked] = await boardIssues(asOwner);
    const feed = await asOwner
      .issues({ issueId: linked!.id })
      .feed.get({ query: { filter: 'comments' } });
    expect(feed.data!.items).toMatchObject([{ body }]);
  });
});
