import { beforeEach, describe, expect, it } from 'bun:test';
import { resolveEmailConfig, setEmailSettings } from '@repo/auth';
import { getInstanceEmailConfig } from '@repo/db';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup } from '../helpers';

describe('god email settings', () => {
  beforeEach(resetDb);

  it('refuses a test from a plain user', async () => {
    await setup();
    const user = await addUser({ email: 'member@example.com' });

    const res = await user.api.god['email-settings'].test.post();

    expect(res.status).toBe(403);
  });

  it('refuses a test until a provider is configured', async () => {
    const { god } = await setup();

    const res = await god.api.god['email-settings'].test.post();

    expect(res.status).toBe(400);
    expect(res.error!.value).toMatchObject({ error: 'Configure an email provider first' });
  });

  it('tests draft provider settings without persisting them', async () => {
    const { god } = await setup();

    const res = await god.api.god['email-settings'].test.post({
      smtp: {
        enabled: true,
        host: '127.0.0.1',
        port: 1,
        encryption: 'none',
        username: '',
        timeout: 1,
      },
      resend: { enabled: false },
      from: 'noreply@example.com',
    });

    // Port 1 is deliberately unreachable. Reaching the transport proves the draft
    // was used instead of being rejected as an unconfigured saved provider.
    expect(res.status).toBe(502);
    expect(await getInstanceEmailConfig()).toBeNull();
  });

  it('refuses an SMTP timeout longer than a send may last', async () => {
    const { god } = await setup();
    // Unreachable, so without the cap the test send fails at once instead of waiting.
    const smtp = {
      enabled: true,
      host: '127.0.0.1',
      port: 1,
      encryption: 'none' as const,
      username: '',
      timeout: 61,
    };

    const saved = await god.api.god['email-settings'].put({
      smtp,
      resend: { enabled: false },
      from: 'noreply@example.com',
    });
    const tested = await god.api.god['email-settings'].test.post({
      smtp,
      resend: { enabled: false },
      from: 'noreply@example.com',
    });

    expect(saved.status).toBe(400);
    expect(tested.status).toBe(400);
    expect(await getInstanceEmailConfig()).toBeNull();
  });

  it('reuses a saved secret while resolving a draft without changing storage', async () => {
    await setup();
    await setEmailSettings({
      smtp: {
        enabled: true,
        host: 'smtp.saved.example',
        port: 587,
        encryption: 'tls',
        username: 'saved@example.com',
        password: 'stored-secret',
        timeout: 10,
      },
      resend: { enabled: false },
      from: 'saved@example.com',
    });

    const draft = await resolveEmailConfig({
      smtp: {
        enabled: true,
        host: 'smtp.saved.example',
        port: 587,
        encryption: 'tls',
        username: 'saved@example.com',
        timeout: 5,
      },
      from: 'draft@example.com',
    });

    expect(draft.smtp).toMatchObject({ timeout: 5, password: 'stored-secret' });
    expect(await getInstanceEmailConfig()).toMatchObject({
      smtp: { timeout: 10, password: 'stored-secret' },
      from: 'saved@example.com',
    });
  });

  it('asks for the password again before another server is tested or saved', async () => {
    const { god } = await setup();
    const settings = god.api.god['email-settings'];
    const smtp = {
      enabled: true,
      host: 'smtp.saved.example',
      port: 587,
      encryption: 'none' as const,
      username: 'saved@example.com',
      timeout: 1,
    };
    await settings.put({ smtp: { ...smtp, password: 'stored-secret' }, from: 'a@example.com' });
    const moved = { smtp: { ...smtp, host: '127.0.0.1', port: 1 } };

    for (const res of [await settings.test.post(moved), await settings.put(moved)]) {
      expect(res.status).toBe(400);
      expect(res.error!.value).toMatchObject({
        error: 'SMTP password is required for this username',
      });
    }
    expect((await settings.get()).data!.smtp).toMatchObject({
      host: 'smtp.saved.example',
      hasPassword: true,
    });

    const resent = await settings.put({ smtp: { ...moved.smtp, password: 'other-secret' } });
    expect(resent.data!.smtp).toMatchObject({ host: '127.0.0.1', hasPassword: true });
  });

  it('asks for the password again before it is tested or saved without TLS', async () => {
    const { god } = await setup();
    const settings = god.api.god['email-settings'];
    const smtp = {
      enabled: true,
      host: '127.0.0.1',
      port: 1,
      encryption: 'tls' as const,
      username: 'saved@example.com',
      timeout: 1,
    };
    await settings.put({ smtp: { ...smtp, password: 'stored-secret' }, from: 'a@example.com' });
    const plain = { smtp: { ...smtp, encryption: 'none' as const } };

    for (const res of [await settings.test.post(plain), await settings.put(plain)]) {
      expect(res.status).toBe(400);
      expect(res.error!.value).toMatchObject({
        error: 'SMTP password is required for this username',
      });
    }
    expect((await settings.get()).data!.smtp).toMatchObject({
      encryption: 'tls',
      hasPassword: true,
    });
  });

  it('asks for the password when a server changed while email was off is turned on', async () => {
    const { god } = await setup();
    const settings = god.api.god['email-settings'];
    const smtp = {
      enabled: true,
      host: 'smtp.saved.example',
      port: 587,
      encryption: 'none' as const,
      username: 'saved@example.com',
      timeout: 1,
    };
    await settings.put({ smtp: { ...smtp, password: 'stored-secret' }, from: 'a@example.com' });
    const moved = { ...smtp, host: 'smtp.other.example' };

    const off = await settings.put({ smtp: { ...moved, enabled: false } });
    expect(off.data!.smtp).toMatchObject({ enabled: false, hasPassword: false });
    expect((await settings.put({ smtp: moved })).status).toBe(400);
  });

  it('still saves a provider that already sends without a password', async () => {
    const { god } = await setup();
    const smtp = {
      enabled: true,
      host: 'relay.example',
      port: 25,
      encryption: 'none' as const,
      username: 'relay@example.com',
      timeout: 1,
    };
    await setEmailSettings({ smtp, from: 'a@example.com' });

    const res = await god.api.god['email-settings'].put({ smtp, allowProjects: true });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ allowProjects: true, smtp: { enabled: true } });
  });
});
