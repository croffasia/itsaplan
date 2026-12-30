import { describe, it, expect, beforeEach } from 'bun:test';
import { app } from '../../../../app';
import { getOnlyOfficeConfig } from '@repo/db';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup } from '../helpers';

const publicOrigins = async () =>
  (await app.handle(new Request('http://localhost/onlyoffice-origins'))).json() as Promise<{
    origins: string[];
  }>;

describe('god onlyoffice settings', () => {
  beforeEach(resetDb);

  it('refuses both routes for a user who is not the instance owner', async () => {
    await setup();
    const outsider = await addUser();

    expect((await outsider.api.god['onlyoffice-settings'].get()).status).toBe(403);
    expect(
      (
        await outsider.api.god['onlyoffice-settings'].put({
          enabled: true,
          documentServerUrl: 'http://192.168.0.22:59082',
          jwtSecret: 'secret',
        })
      ).status,
    ).toBe(403);
  });

  it('starts disabled and exposes no Document Server origin', async () => {
    const { god } = await setup();

    expect((await god.api.god['onlyoffice-settings'].get()).data).toEqual({
      enabled: false,
      documentServerUrl: '',
      jwtHeader: '',
      callbackBaseUrl: '',
      hasJwtSecret: false,
    });
    expect(await publicOrigins()).toEqual({ origins: [] });
  });

  it('stores settings without returning the JWT secret', async () => {
    const { god } = await setup();

    const put = await god.api.god['onlyoffice-settings'].put({
      enabled: true,
      documentServerUrl: 'http://192.168.0.22:59082/',
      jwtSecret: 'shared-secret',
      jwtHeader: 'VuethorizationJwt',
      callbackBaseUrl: 'https://192.168.0.26:4150/api',
    });

    expect(put.status).toBe(200);
    expect(put.data).toEqual({
      enabled: true,
      documentServerUrl: 'http://192.168.0.22:59082',
      jwtHeader: 'VuethorizationJwt',
      callbackBaseUrl: 'https://192.168.0.26:4150/api',
      hasJwtSecret: true,
    });
    expect(put.data).not.toHaveProperty('jwtSecret');
    expect(await getOnlyOfficeConfig()).toMatchObject({
      jwtSecret: 'shared-secret',
      jwtHeader: 'VuethorizationJwt',
    });
    expect(await publicOrigins()).toEqual({ origins: ['http://192.168.0.22:59082'] });
  });

  it('keeps the stored secret when the put body omits jwtSecret', async () => {
    const { god } = await setup();
    const settings = god.api.god['onlyoffice-settings'];
    await settings.put({
      enabled: true,
      documentServerUrl: 'http://oo.test',
      jwtSecret: 'kept',
    });

    const put = await settings.put({
      documentServerUrl: 'http://oo.test:8080',
      jwtHeader: 'Authorization',
    });

    expect(put.data).toMatchObject({
      documentServerUrl: 'http://oo.test:8080',
      jwtHeader: 'Authorization',
      hasJwtSecret: true,
    });
    expect((await getOnlyOfficeConfig()).jwtSecret).toBe('kept');
  });

  it('refuses to enable without a Document Server URL and a JWT secret', async () => {
    const { god } = await setup();

    expect((await god.api.god['onlyoffice-settings'].put({ enabled: true })).status).toBe(400);
    expect(
      (
        await god.api.god['onlyoffice-settings'].put({
          enabled: true,
          documentServerUrl: 'http://oo.test',
        })
      ).status,
    ).toBe(400);
  });

  it('refuses a non-http Document Server URL', async () => {
    const { god } = await setup();

    expect(
      (
        await god.api.god['onlyoffice-settings'].put({
          documentServerUrl: 'javascript:alert(1)',
          jwtSecret: 'x',
        })
      ).status,
    ).toBe(400);
  });
});
