import { describe, it, expect, beforeEach } from 'bun:test';
import { eq } from 'drizzle-orm';
import { auth } from '@repo/auth';
import { db, setSetting, userPreference } from '@repo/db';
import { authedApi } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { getAppVersion } from '../../updates';
import { resetDb } from '#tests/helpers/db';

// The screen shown once after an upgrade. The report, the backup and the record of
// what the upgrade applied are app_setting rows — written by the teams migration and
// by the api on startup — and resetDb truncates that table, so a test that wants them writes
// them itself. The report only reaches the screen when the last run applied its
// migration, which is what keeps it off a later release.

const REPORT = {
  version: 1,
  teams: [{ name: 'alice', projects: [{ key: 'WEB', name: 'Website' }] }],
  renamed: { roles: [{ from: 'QA', to: 'QA (Website)' }] },
  merged: { roles: 1, agentTools: 0 },
  movedInvites: 2,
  droppedNotificationSettings: ['Website'],
};

// The pair an upgrade that applied the teams migration leaves behind.
async function recordTeamsUpgrade() {
  await setSetting('migration.last', { migrations: ['0114_something', '0119_teams'] });
  await setSetting('migration.teams', REPORT);
}

async function signUpClient() {
  const user = await signUpTestUser();
  return { user, api: authedApi(user.cookie) };
}

// An account from before the screen existed, which has no preferences. Sign-up records the
// running release as seen, so a new account has nothing pending.
async function signUpBeforeTheScreen() {
  const client = await signUpClient();
  await db.delete(userPreference).where(eq(userPreference.userId, client.user.userId));
  return client;
}

describe('whats-new', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('shows a new account nothing until the next upgrade', async () => {
    const { api } = await signUpClient();

    const res = await api.settings['whats-new'].get();
    expect(res.data).toMatchObject({ pending: false, releases: [] });
  });

  it('stores the language of the browser that signed up', async () => {
    const res = await auth.api.signUpEmail({
      body: { email: 'ru@example.com', password: 'test-password-123', name: 'Ru' },
      headers: new Headers({ 'accept-language': 'ru' }),
      asResponse: true,
    });
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');

    const stored = await authedApi(cookie, { 'accept-language': 'en' }).account.preferences.get();
    expect(stored.data?.locale).toBe('ru');
  });

  it('is pending until the user closes it', async () => {
    const { api } = await signUpBeforeTheScreen();

    const first = await api.settings['whats-new'].get();
    expect(first.status).toBe(200);
    expect(first.data?.pending).toBe(true);

    const seen = await api.settings['whats-new'].seen.post();
    expect(seen.data?.version).toBe(first.data!.version);

    const second = await api.settings['whats-new'].get();
    expect(second.data?.pending).toBe(false);
  });

  // The first account in a fresh database is the instance owner, who can't turn it off.
  it.each([
    { who: 'a member', owner: false, pending: false },
    { who: 'the instance owner', owner: true, pending: true },
  ])('turned off by $who is pending: $pending', async ({ owner, pending }) => {
    if (!owner) await signUpClient();
    const { api } = await signUpBeforeTheScreen();
    expect((await api.settings['whats-new'].get()).data?.pending).toBe(true);

    await api.account.preferences.patch({ whatsNewHidden: true });

    const res = await api.settings['whats-new'].get();
    expect(res.data?.pending).toBe(pending);
  });

  it('keeps the language of the browser for a user with no preferences yet', async () => {
    const { user } = await signUpBeforeTheScreen();
    const api = authedApi(user.cookie, { 'accept-language': 'ru' });

    await api.settings['whats-new'].seen.post();

    const stored = await authedApi(user.cookie, {
      'accept-language': 'en',
    }).account.preferences.get();
    expect(stored.data?.locale).toBe('ru');
  });

  it('carries the running release, from the changelog when the feed is unreachable', async () => {
    const { api } = await signUpBeforeTheScreen();

    const res = await api.settings['whats-new'].get();
    const running = res.data!.version;
    // The suite never reads the release feed, so the notes come from CHANGELOG.md.
    expect(res.data?.releases.map((r) => r.version)).toEqual([running]);
    expect(res.data?.releases[0]?.notesFormat).toBe('markdown');
  });

  const backup = {
    path: '/backups/itsaplan-test.dump',
    sizeBytes: 1234,
    migrations: ['0120_example'],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
  const run = { migrations: backup.migrations, version: getAppVersion(), backupPath: backup.path };

  it('shows the matching dump only to the instance owner', async () => {
    const owner = await signUpClient();
    const other = await signUpClient();
    await setSetting('backup.last', backup);
    await setSetting('migration.last', run);
    expect((await owner.api.settings['whats-new'].get()).data?.backup).toMatchObject({
      path: backup.path,
      migrations: backup.migrations,
    });
    expect((await other.api.settings['whats-new'].get()).data?.backup).toBeNull();
  });

  it('omits an earlier, skipped, mismatched or expired dump', async () => {
    const { api } = await signUpClient();
    await setSetting('backup.last', backup);
    for (const record of [
      { migrations: run.migrations },
      { ...run, version: '0.0.0' },
      { ...run, backupPath: null },
      { ...run, backupPath: '/backups/another.dump' },
    ]) {
      await setSetting('migration.last', record);
      expect((await api.settings['whats-new'].get()).data?.backup).toBeNull();
    }
    await setSetting('migration.last', run);
    await setSetting('backup.last', { ...backup, expiresAt: new Date(0).toISOString() });
    expect((await api.settings['whats-new'].get()).data?.backup).toBeNull();
  });

  it('gives the instance owner the migration report', async () => {
    const { api } = await signUpClient();
    await recordTeamsUpgrade();

    const res = await api.settings['whats-new'].get();
    expect(res.data?.migration).toMatchObject({ movedInvites: 2 });
    expect(res.data?.migration?.renamed.roles).toHaveLength(1);
  });

  it('hides the report from an account that is not the instance owner', async () => {
    await signUpClient();
    const other = await signUpClient();
    await recordTeamsUpgrade();

    const res = await other.api.settings['whats-new'].get();
    expect(res.data?.migration).toBeNull();
    expect(res.data?.backup).toBeNull();
  });

  it('hides the report on an upgrade that did not apply its migration', async () => {
    const { api } = await signUpClient();
    await recordTeamsUpgrade();
    await setSetting('migration.last', { migrations: ['0120_later_release'] });

    const res = await api.settings['whats-new'].get();
    expect(res.data?.migration).toBeNull();
  });

  it('hides the report on a fresh install, which applied nothing over existing data', async () => {
    const { api } = await signUpClient();
    await setSetting('migration.teams', REPORT);

    const res = await api.settings['whats-new'].get();
    expect(res.data?.migration).toBeNull();
  });
});
