import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

describe('GET /slugs/:slug', () => {
  beforeEach(resetDb);

  it('says whether a team or workspace redirects from the slug', async () => {
    const owner = await signUpTestUser();
    const api = authedApi(owner.cookie);
    const reader = authedApi((await signUpTestUser()).cookie);
    const teamId = (await api.teams.get()).data![0]!.id;
    const { workspaceId } = owner;
    await api.teams({ teamId }).patch({ slug: 'ops' });
    await api.teams({ teamId }).patch({ slug: 'operations' });
    await api.workspaces({ workspaceId: workspaceId! }).patch({ slug: 'acme' });
    await api.workspaces({ workspaceId: workspaceId! }).patch({ slug: 'acme-labs' });

    expect((await reader.slugs({ slug: 'ops' }).get()).data).toEqual({ redirects: true });
    expect((await reader.slugs({ slug: 'acme' }).get()).data).toEqual({ redirects: true });
    expect((await reader.slugs({ slug: 'operations' }).get()).data).toEqual({ redirects: false });
    expect((await reader.slugs({ slug: 'unused' }).get()).data).toEqual({ redirects: false });
  });

  it('refuses a value that is no slug', async () => {
    const api = authedApi((await signUpTestUser()).cookie);

    expect((await api.slugs({ slug: 'Not-A-Slug' }).get()).status).toBe(400);
  });
});
