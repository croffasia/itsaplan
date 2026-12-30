import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { setOnlyOfficeSettings } from '../../service';
import { signOnlyOfficeJwt } from '../../jwt';
import { app } from '../../../../app';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

async function setupDocx() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'DOC', name: 'Docs' });
  const view = await asOwner.projects({ projectKey: 'DOC' }).get();
  const columnId = view.data!.columns[0].id;
  const issue = await asOwner
    .projects({ projectKey: 'DOC' })
    .issues.post({ columnId, title: 'Task' });
  const uploaded = await asOwner.issues({ issueId: issue.data!.id }).attachments.post({
    file: new File(['PK'], 'brief.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
  });
  return { asOwner, publicId: uploaded.data!.id };
}

describe('onlyoffice attachment session and callback', () => {
  beforeEach(resetDb);

  afterEach(async () => {
    await setOnlyOfficeSettings({ enabled: false, documentServerUrl: '', jwtSecret: '' });
  });

  it('refuses a session while OnlyOffice is off', async () => {
    const { asOwner, publicId } = await setupDocx();
    const res = await asOwner.attachments({ publicId }).onlyoffice.post({ mode: 'edit' });
    expect(res.status).toBe(400);
  });

  it('returns a signed editor config for a docx attachment', async () => {
    process.env.API_URL = 'https://iap.test/api';
    await setOnlyOfficeSettings({
      enabled: true,
      documentServerUrl: 'http://oo.test:59082',
      jwtSecret: 'shared-secret',
      jwtHeader: 'VuethorizationJwt',
    });
    const { asOwner, publicId } = await setupDocx();

    const res = await asOwner.attachments({ publicId }).onlyoffice.post({
      mode: 'edit',
      lang: 'zh-CN',
    });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      documentServerUrl: 'http://oo.test:59082',
      apiScriptUrl: 'http://oo.test:59082/web-apps/apps/api/documents/api.js',
    });
    const config = res.data!.config as {
      token: string;
      document: { url: string; fileType: string };
      editorConfig: { callbackUrl: string; mode: string; lang: string };
    };
    expect(config.document.fileType).toBe('docx');
    expect(config.document.url).toBe(`https://iap.test/api/attachments/${publicId}/raw`);
    expect(config.editorConfig.callbackUrl).toBe(
      `https://iap.test/api/onlyoffice/callback/attachments/${publicId}`,
    );
    expect(config.editorConfig.mode).toBe('edit');
    expect(config.editorConfig.lang).toBe('zh-CN');
    expect(typeof config.token).toBe('string');
  });

  it('rejects a callback without a valid JWT', async () => {
    await setOnlyOfficeSettings({
      enabled: true,
      documentServerUrl: 'http://oo.test:59082',
      jwtSecret: 'shared-secret',
    });
    const { publicId } = await setupDocx();

    const res = await app.handle(
      new Request(`http://localhost/onlyoffice/callback/attachments/${publicId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 2, url: 'http://oo.test:59082/cache/file.docx' }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: 1 });
  });

  it('acks a non-save status without downloading', async () => {
    await setOnlyOfficeSettings({
      enabled: true,
      documentServerUrl: 'http://oo.test:59082',
      jwtSecret: 'shared-secret',
      jwtHeader: 'VuethorizationJwt',
    });
    const { publicId } = await setupDocx();
    const token = signOnlyOfficeJwt({ status: 1 }, 'shared-secret');

    const res = await app.handle(
      new Request(`http://localhost/onlyoffice/callback/attachments/${publicId}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          VuethorizationJwt: token,
        },
        body: JSON.stringify({ status: 1 }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: 0 });
  });

  it('rejects a session JWT used as a save callback with an unsigned body', async () => {
    await setOnlyOfficeSettings({
      enabled: true,
      documentServerUrl: 'http://oo.test:59082',
      jwtSecret: 'shared-secret',
      jwtHeader: 'VuethorizationJwt',
    });
    const { asOwner, publicId } = await setupDocx();
    const session = await asOwner.attachments({ publicId }).onlyoffice.post({ mode: 'edit' });
    const sessionToken = (session.data!.config as { token: string }).token;

    const res = await app.handle(
      new Request(`http://localhost/onlyoffice/callback/attachments/${publicId}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          VuethorizationJwt: sessionToken,
        },
        body: JSON.stringify({
          status: 2,
          url: 'http://oo.test:59082/cache/forged.docx',
          key: `${publicId}_forged`,
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: 1 });
  });

  it('rejects a save callback whose signed key does not match the path publicId', async () => {
    await setOnlyOfficeSettings({
      enabled: true,
      documentServerUrl: 'http://oo.test:59082',
      jwtSecret: 'shared-secret',
      jwtHeader: 'VuethorizationJwt',
    });
    const { publicId } = await setupDocx();
    const otherId = '00000000-0000-4000-8000-000000000099';
    const token = signOnlyOfficeJwt(
      {
        status: 2,
        url: 'http://oo.test:59082/cache/file.docx',
        key: `${otherId}_1_abc`,
      },
      'shared-secret',
    );

    const res = await app.handle(
      new Request(`http://localhost/onlyoffice/callback/attachments/${publicId}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          VuethorizationJwt: token,
        },
        body: JSON.stringify({ status: 2 }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: 1 });
  });
});
