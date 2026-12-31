import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { db, gitManagedRepository } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// Webhooks the instance manages through a provider connection, against a provider served
// on localhost. The SSRF guard refuses http and loopback hosts under NODE_ENV=test, so
// each case runs as development, the way the @repo/net tests reach a local server.

type FakeProvider = 'github' | 'gitea' | 'gitlab';

const API_PREFIX: Record<FakeProvider, string> = {
  github: '/api/v3',
  gitea: '/api/v1',
  gitlab: '/api/v4',
};

interface Hook {
  id: number;
  url: string;
  secret: string;
}

function fakeProvider(provider: FakeProvider) {
  const hooks = new Map<number, Hook>();
  const control = { refuseCreate: false, refuseToken: false };
  let nextId = 1;
  const prefix = API_PREFIX[provider];
  const hooksPath = provider === 'gitlab' ? '/projects/1/hooks' : '/repos/acme/site/hooks';
  const show = (hook: Hook) =>
    provider === 'gitlab'
      ? { id: hook.id, url: hook.url }
      : { id: hook.id, config: { url: hook.url, content_type: 'json' } };
  const read = (body: Record<string, unknown>) => {
    if (provider === 'gitlab') return { url: body.url as string, secret: body.token as string };
    const config = body.config as Record<string, string>;
    return { url: config.url!, secret: config.secret! };
  };

  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      if (control.refuseToken)
        return Response.json({ message: 'Bad credentials' }, { status: 401 });
      const path = new URL(req.url).pathname.slice(prefix.length);
      if (path === '/user') {
        const auth =
          req.headers.get('authorization') ?? req.headers.get('private-token') ?? 'token-1';
        const second = auth.includes('token-2');
        return Response.json(
          second
            ? { id: 2, login: 'hubot', username: 'hubot' }
            : { id: 1, login: 'octo', username: 'octo' },
        );
      }
      if (path === '/repositories/1' || path === '/projects/1') {
        return Response.json({
          id: 1,
          full_name: 'acme/site',
          path_with_namespace: 'acme/site',
          html_url: 'https://git.example/acme/site',
          web_url: 'https://git.example/acme/site',
          permissions: { admin: true },
        });
      }
      if (path === hooksPath && req.method === 'GET') {
        return Response.json([...hooks.values()].map(show));
      }
      if (path === hooksPath && req.method === 'POST') {
        if (control.refuseCreate)
          return Response.json(
            {
              message: 'Validation Failed',
              errors: [
                {
                  resource: 'Hook',
                  code: 'custom',
                  message: 'Hook already exists on this repository',
                },
              ],
            },
            { status: 422 },
          );
        const hook = { id: nextId++, ...read((await req.json()) as Record<string, unknown>) };
        hooks.set(hook.id, hook);
        return Response.json(show(hook), { status: 201 });
      }
      const match = path.match(/\/hooks\/(\d+)$/);
      const hook = match ? hooks.get(Number(match[1])) : undefined;
      if (match && (req.method === 'PATCH' || req.method === 'PUT')) {
        if (!hook) return Response.json({ message: 'Not Found' }, { status: 404 });
        Object.assign(hook, read((await req.json()) as Record<string, unknown>));
        return Response.json(show(hook));
      }
      if (match && req.method === 'DELETE' && hook) {
        hooks.delete(hook.id);
        return new Response(null, { status: 204 });
      }
      return Response.json({ message: 'Not Found' }, { status: 404 });
    },
  });
  return {
    baseUrl: `http://127.0.0.1:${server.port}`,
    hooks,
    control,
    stop: () => server.stop(true),
  };
}

async function setup(provider: FakeProvider, fake: ReturnType<typeof fakeProvider>) {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const teamId = created.data!.teamId;
  const connection = await saveToken(asOwner, teamId, provider, fake.baseUrl);
  const connected = await asOwner
    .projects({ projectKey: 'MKT' })
    .settings.git.connections({ connectionId: connection.id })
    .repositories.post({ externalIds: ['1'] });
  expect(connected.status).toBe(200);
  return {
    asOwner,
    teamId,
    connectionId: connection.id,
    repositoryId: connected.data!.repositories[0]!.id,
  };
}

async function saveToken(
  asOwner: Api,
  teamId: number,
  provider: FakeProvider,
  baseUrl: string,
  token = 'token-1',
) {
  const response = await asOwner
    .teams({ teamId })
    .settings.git.connections.post({ provider, baseUrl, token });
  expect(response.status).toBe(201);
  return response.data!;
}

async function settings(asOwner: Api) {
  return (await asOwner.projects({ projectKey: 'MKT' }).settings.git.get()).data!;
}

describe('Managed repository webhooks', () => {
  const environment = { ...process.env };
  let fake: ReturnType<typeof fakeProvider> | null = null;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    delete process.env.GIT_WEBHOOK_BASE_URL;
  });

  afterEach(() => {
    fake?.stop();
    fake = null;
    process.env.NODE_ENV = environment.NODE_ENV;
    if (environment.GIT_WEBHOOK_BASE_URL === undefined) delete process.env.GIT_WEBHOOK_BASE_URL;
    else process.env.GIT_WEBHOOK_BASE_URL = environment.GIT_WEBHOOK_BASE_URL;
  });

  it('builds the payload URL from API_URL when GIT_WEBHOOK_BASE_URL is unset', async () => {
    fake = fakeProvider('github');
    const { asOwner } = await setup('github', fake);

    const current = await settings(asOwner);
    expect(current.payloadUrl).toBe(`${process.env.API_URL}/webhooks/git/${current.webhookId}`);
    expect([...fake.hooks.values()]).toMatchObject([{ url: current.payloadUrl }]);
  });

  it('builds the payload URL from GIT_WEBHOOK_BASE_URL when it is set', async () => {
    process.env.GIT_WEBHOOK_BASE_URL = 'https://hooks.example.com/';
    fake = fakeProvider('github');
    const { asOwner } = await setup('github', fake);

    const current = await settings(asOwner);
    expect(current.payloadUrl).toBe(`https://hooks.example.com/webhooks/git/${current.webhookId}`);
    expect([...fake.hooks.values()]).toMatchObject([{ url: current.payloadUrl }]);
  });

  for (const provider of ['github', 'gitea', 'gitlab'] as const) {
    it(`updates the stored ${provider} hook in place when the base URL changes`, async () => {
      fake = fakeProvider(provider);
      const { asOwner, teamId } = await setup(provider, fake);

      process.env.GIT_WEBHOOK_BASE_URL = 'https://hooks.example.com';
      await saveToken(asOwner, teamId, provider, fake.baseUrl);

      const current = await settings(asOwner);
      expect(current.payloadUrl).toStartWith('https://hooks.example.com/webhooks/git/');
      expect([...fake.hooks.values()]).toMatchObject([{ id: 1, url: current.payloadUrl }]);
    });
  }

  it('updates a hook whose URL was edited by hand instead of adding a second one', async () => {
    fake = fakeProvider('github');
    const { asOwner, teamId } = await setup('github', fake);
    fake.hooks.get(1)!.url = 'https://edited.example.com/webhooks/git/x';

    await saveToken(asOwner, teamId, 'github', fake.baseUrl);

    const current = await settings(asOwner);
    expect([...fake.hooks.values()]).toMatchObject([{ id: 1, url: current.payloadUrl }]);
  });

  it('sends a regenerated secret to the stored hook', async () => {
    fake = fakeProvider('github');
    const { asOwner } = await setup('github', fake);
    process.env.GIT_WEBHOOK_BASE_URL = 'https://hooks.example.com';

    const regenerated = await asOwner.projects({ projectKey: 'MKT' }).settings.git.secret.post();

    expect(regenerated.data!.payloadUrl).toStartWith('https://hooks.example.com/webhooks/git/');
    expect([...fake.hooks.values()]).toEqual([
      { id: 1, url: regenerated.data!.payloadUrl, secret: regenerated.data!.secret },
    ]);
  });

  it('creates the hook again when the stored one is gone', async () => {
    fake = fakeProvider('github');
    const { asOwner } = await setup('github', fake);
    fake.hooks.delete(1);

    const regenerated = await asOwner.projects({ projectKey: 'MKT' }).settings.git.secret.post();

    expect([...fake.hooks.values()]).toEqual([
      { id: 2, url: regenerated.data!.payloadUrl, secret: regenerated.data!.secret },
    ]);
    const connections = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections.get();
    expect(connections.data![0]!.repositories).toMatchObject([
      { fullName: 'acme/site', status: 'connected', lastError: null },
    ]);
  });

  it('removes the hook when the team connection is disconnected', async () => {
    fake = fakeProvider('github');
    const { asOwner, teamId, connectionId } = await setup('github', fake);

    const res = await asOwner.teams({ teamId }).settings.git.connections({ connectionId }).delete();

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ failedWebhooks: 0 });
    expect(fake.hooks.size).toBe(0);
  });

  it('disconnects the team connection when the host does not answer', async () => {
    fake = fakeProvider('github');
    const { asOwner, teamId, connectionId } = await setup('github', fake);
    fake.stop();

    const res = await asOwner.teams({ teamId }).settings.git.connections({ connectionId }).delete();

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ failedWebhooks: 1 });
    const connections = await asOwner.teams({ teamId }).settings.git.connections.get();
    expect(connections.data).toEqual([]);
  });

  it('disconnects a repository when the host refuses the token', async () => {
    fake = fakeProvider('github');
    const { asOwner, connectionId, repositoryId } = await setup('github', fake);
    fake.control.refuseToken = true;

    const res = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections({ connectionId })
      .repositories({ repositoryId })
      .delete();

    expect(res.status).toBe(200);
    expect(res.data).toEqual({ failedWebhooks: 1 });
    expect(fake.hooks.size).toBe(1);
    const connections = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections.get();
    expect(connections.data![0]!.repositories).toEqual([]);
  });

  // A project's second row for one repository, which connecting it no longer makes.
  async function shareRepository(repositoryId: number, connectionId: number) {
    const [row] = await db
      .select()
      .from(gitManagedRepository)
      .where(eq(gitManagedRepository.id, repositoryId));
    await db.insert(gitManagedRepository).values({ ...row!, id: undefined, connectionId });
  }

  it('keeps a webhook another connection of the project uses until the last one goes', async () => {
    fake = fakeProvider('github');
    const { asOwner, teamId, connectionId, repositoryId } = await setup('github', fake);
    const second = await saveToken(asOwner, teamId, 'github', fake.baseUrl, 'token-2');
    await shareRepository(repositoryId, second.id);

    const first = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections({ connectionId })
      .repositories({ repositoryId })
      .delete();
    expect(first.data).toEqual({ failedWebhooks: 0 });
    expect(fake.hooks.size).toBe(1);

    const last = await asOwner
      .teams({ teamId })
      .settings.git.connections({ connectionId: second.id })
      .delete();
    expect(last.data).toEqual({ failedWebhooks: 0 });
    expect(fake.hooks.size).toBe(0);
  });

  it('keeps a webhook another connection uses when a team connection is disconnected', async () => {
    fake = fakeProvider('github');
    const { asOwner, teamId, connectionId, repositoryId } = await setup('github', fake);
    const second = await saveToken(asOwner, teamId, 'github', fake.baseUrl, 'token-2');
    await shareRepository(repositoryId, second.id);

    await asOwner.teams({ teamId }).settings.git.connections({ connectionId }).delete();

    expect(fake.hooks.size).toBe(1);
  });

  it('moves a repository to the connection it is connected through again', async () => {
    fake = fakeProvider('github');
    const { asOwner, teamId, connectionId, repositoryId } = await setup('github', fake);
    const second = await saveToken(asOwner, teamId, 'github', fake.baseUrl, 'token-2');

    const moved = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections({ connectionId: second.id })
      .repositories.post({ externalIds: ['1'] });

    expect(moved.data!.repositories).toMatchObject([{ id: repositoryId, status: 'connected' }]);
    expect(fake.hooks.size).toBe(1);
    await asOwner.teams({ teamId }).settings.git.connections({ connectionId }).delete();
    expect(fake.hooks.size).toBe(1);
    const connections = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections.get();
    expect(connections.data).toMatchObject([
      { id: second.id, repositories: [{ id: repositoryId }] },
    ]);
  });

  it('answers with the stored error for a repository whose webhook failed', async () => {
    fake = fakeProvider('github');
    const { asOwner, repositoryId } = await setup('github', fake);
    fake.hooks.clear();
    fake.control.refuseCreate = true;
    await asOwner.projects({ projectKey: 'MKT' }).settings.git.secret.post();

    const mapping = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.repositories({ repositoryId })
      .mapping.get();

    expect(mapping.status).toBe(400);
    expect(mapping.error!.value).toMatchObject({
      error:
        'GitHub rejected the request: Validation Failed: Hook already exists on this repository',
    });
  });

  it('removes managed webhooks when a project is deleted', async () => {
    fake = fakeProvider('github');
    const { asOwner } = await setup('github', fake);
    expect(fake.hooks.size).toBe(1);

    const deleted = await asOwner.projects({ projectKey: 'MKT' }).delete();
    expect(deleted.status).toBe(204);
    expect(fake.hooks.size).toBe(0);
  });

  it('still deletes a project when removing its webhooks fails', async () => {
    fake = fakeProvider('github');
    const { asOwner } = await setup('github', fake);
    fake.stop();

    const deleted = await asOwner.projects({ projectKey: 'MKT' }).delete();
    expect(deleted.status).toBe(204);
    expect((await asOwner.projects({ projectKey: 'MKT' }).get()).status).toBe(404);
  });

  it("shows the provider's reason when it refuses the webhook", async () => {
    fake = fakeProvider('github');
    fake.control.refuseCreate = true;
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const created = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const connection = await saveToken(asOwner, created.data!.teamId, 'github', fake.baseUrl);

    const res = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.git.connections({ connectionId: connection.id })
      .repositories.post({ externalIds: ['1'] });

    expect(res.status).toBe(400);
    expect(res.error!.value).toMatchObject({
      error:
        'GitHub rejected the request: Validation Failed: Hook already exists on this repository',
    });
  });
});
