import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { setGodSectionsOff } from '#shared/god-sections';
import { resetDb } from '#tests/helpers/db';
import { setup } from '../helpers';

// The god mode sections and blocks a build turns off answer 403 on the routes that serve them.

describe('god sections that are off', () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterEach(() => {
    setGodSectionsOff();
  });

  it('keeps every route open while the build turns nothing off', async () => {
    const { god } = await setup();

    expect((await god.api.god['storage-settings'].get()).status).toBe(200);
    expect((await god.api.god['agent-settings'].get()).status).toBe(200);
  });

  it('refuses every route of a section that is off and leaves the others open', async () => {
    const { god } = await setup();
    setGodSectionsOff(['storage', 'scim']);

    const read = await god.api.god['storage-settings'].get();
    const write = await god.api.god['storage-settings'].put({ maxAttachmentMb: 10 });
    const nested = await god.api.god.scim.groups.get();

    expect(read.status).toBe(403);
    expect(read.error?.value).toMatchObject({ code: 'GOD_SECTION_OFF' });
    expect(write.status).toBe(403);
    expect(nested.status).toBe(403);
    expect((await god.api.god['job-settings'].get()).status).toBe(200);
    expect((await god.api.god.updates.get()).status).toBe(200);
  });

  it('refuses the routes of a block that is off, and of every block of a section that is off', async () => {
    const { god } = await setup();

    setGodSectionsOff(['general.agents']);
    expect((await god.api.god['agent-settings'].get()).status).toBe(403);
    expect((await god.api.god['sharing-settings'].get()).status).toBe(200);

    setGodSectionsOff(['general']);
    expect((await god.api.god['sharing-settings'].get()).status).toBe(403);
  });

  it('refuses the check for a newer release while it is off', async () => {
    const { god } = await setup();
    setGodSectionsOff(['updates']);

    expect((await god.api.god.updates.get()).status).toBe(403);
    expect((await god.api.god.updates.releases.get()).status).toBe(403);
    expect((await god.api.god.updates.check.post()).status).toBe(403);
    expect((await god.api.god['job-settings'].get()).status).toBe(200);
  });

  it('changes an auth setting only while the part that edits it is on', async () => {
    const { god } = await setup();
    setGodSectionsOff(['general.workspaces']);

    const workspaces = await god.api.god['auth-settings'].put({ personalWorkspaces: false });
    const invites = await god.api.god['auth-settings'].put({ inviteSearch: false });
    const auth = await god.api.god['auth-settings'].put({ inviteTtlDays: 3 });

    expect(workspaces.status).toBe(403);
    expect(invites.status).toBe(200);
    expect(auth.status).toBe(200);
  });

  it('keeps the auth settings readable while one part that reads them is on', async () => {
    const { god } = await setup();

    setGodSectionsOff(['authentication']);
    expect((await god.api.god['auth-settings'].get()).status).toBe(200);
    expect((await god.api.god['auth-settings'].put({ inviteTtlDays: 3 })).status).toBe(403);

    setGodSectionsOff(['authentication', 'general']);
    expect((await god.api.god['auth-settings'].get()).status).toBe(403);
  });
});
