import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setAuthSettings } from '@repo/auth';
import { setOwnedWorkspaceLimit } from '#shared/limits';
import { authedApi } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

beforeEach(async () => {
  await resetDb();
  process.env.EDITION = 'pro';
});
afterEach(() => {
  delete process.env.EDITION;
  setOwnedWorkspaceLimit();
});

// The instance owner first, so the person who acts is a plain user.
async function plainUser() {
  await signUpTestUser({ name: 'Root' });
  return authedApi((await signUpTestUser({ name: 'Ann', team: false })).cookie);
}

describe('POST /workspaces', () => {
  it('is not there without the edition', async () => {
    const api = await plainUser();
    setOwnedWorkspaceLimit(0);
    delete process.env.EDITION;

    expect((await api.workspaces.post({ name: 'Acme' })).status).toBe(404);
  });

  it('creates a workspace the caller owns once the limit is lifted', async () => {
    const api = await plainUser();
    setOwnedWorkspaceLimit(0);

    const { data, status } = await api.workspaces.post({ name: '  Acme  ' });

    expect(status).toBe(201);
    expect(data).toMatchObject({ name: 'Acme', role: 'owner', managerCount: 1 });
    const names = (await api.workspaces.get()).data!.map((entry) => entry.name);
    expect(names).toContain('Acme');
    expect(names).toHaveLength(2);
  });

  it('refuses a second workspace while one person may own one', async () => {
    const api = await plainUser();

    const { status, error } = await api.workspaces.post({ name: 'Acme' });

    expect(status).toBe(409);
    expect(error!.value).toMatchObject({ error: 'You already own a workspace' });
  });

  it('refuses a person while personal workspaces are off', async () => {
    await signUpTestUser({ name: 'Root' });
    await setAuthSettings({ personalWorkspaces: false });
    const api = authedApi((await signUpTestUser({ name: 'Ann', team: false })).cookie);
    setOwnedWorkspaceLimit(0);

    expect((await api.workspaces.post({ name: 'Acme' })).status).toBe(403);
  });

  it('accepts a 60-character name and refuses an empty, blank or 61-character one', async () => {
    const api = await plainUser();
    setOwnedWorkspaceLimit(0);

    expect((await api.workspaces.post({ name: 'a'.repeat(60) })).status).toBe(201);
    expect((await api.workspaces.post({ name: 'a'.repeat(61) })).status).toBe(400);
    expect((await api.workspaces.post({ name: '' })).status).toBe(400);
    expect((await api.workspaces.post({ name: '   ' })).status).toBe(400);
  });
});
