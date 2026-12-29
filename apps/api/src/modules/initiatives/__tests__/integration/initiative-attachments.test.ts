import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { auth } from '@repo/auth';
import { api, apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';

// Initiative attachments: metadata in Postgres, bytes in the object store (real
// RustFS — see the api Tests setup for S3_*). The raw route is public, like the
// issue one, so an attachment can be embedded in the description.

async function setupInitiative() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const created = await asOwner
    .projects({ projectKey: 'MKT' })
    .initiatives.post({ title: 'Q3 Launch' });
  return { asOwner, initiativeId: created.data!.id };
}

function upload(
  client: ReturnType<typeof authedApi>,
  initiativeId: number,
  name: string,
  content = 'x',
) {
  return client
    .initiatives({ initiativeId })
    .attachments.post({ file: new File([content], name, { type: 'text/plain' }) });
}

describe('initiative attachments', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(clearLimits);

  it('uploads bytes, serves them on the public raw route, and deletes them', async () => {
    const { asOwner, initiativeId } = await setupInitiative();

    const uploaded = await upload(asOwner, initiativeId, 'note.txt', 'hello world');
    expect(uploaded.status).toBe(201);
    expect(uploaded.data).toMatchObject({ filename: 'note.txt', sizeBytes: 11 });
    const publicId = uploaded.data!.id;
    expect(uploaded.data!.url).toBe(`/initiative-attachments/${publicId}/raw`);

    const list = await asOwner.initiatives({ initiativeId }).attachments.get();
    expect(list.status).toBe(200);
    expect(list.data).toHaveLength(1);

    // The raw route is public: fetch it with the anonymous client (no session).
    const raw = await api['initiative-attachments']({ publicId }).raw.get();
    expect(raw.status).toBe(200);
    expect(String(raw.data)).toBe('hello world');

    expect((await asOwner['initiative-attachments']({ publicId }).delete()).status).toBe(204);
    expect((await api['initiative-attachments']({ publicId }).raw.get()).status).toBe(404);
    expect((await asOwner.initiatives({ initiativeId }).attachments.get()).data).toHaveLength(0);
  });

  it('strips the embed of a deleted attachment from the description', async () => {
    const { asOwner, initiativeId } = await setupInitiative();
    const uploaded = await upload(asOwner, initiativeId, 'shot.txt');
    const publicId = uploaded.data!.id;

    await asOwner
      .initiatives({ initiativeId })
      .patch({ description: `before\n\n![shot](${uploaded.data!.url})\n\nafter` });
    await asOwner['initiative-attachments']({ publicId }).delete();

    const read = await asOwner.initiatives({ initiativeId }).get();
    expect(read.data!.description).toBe('before\n\nafter');
  });

  it("counts initiative files against the workspace's storage ceiling", async () => {
    const { asOwner, initiativeId } = await setupInitiative();
    setLimits({ maxStorageBytes: 12 });

    expect((await upload(asOwner, initiativeId, 'a.txt', 'hello')).status).toBe(201);
    expect((await upload(asOwner, initiativeId, 'b.txt', 'hello world!')).status).toBe(413);
    expect((await upload(asOwner, initiativeId, 'c.txt', 'fits')).status).toBe(201);
  });

  it("shares the instance's project quota across the initiatives of a workspace", async () => {
    const { asOwner, initiativeId } = await setupInitiative();
    await asOwner.god['storage-settings'].put({ projectQuotaMb: 1 });
    const other = (
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q4 Launch' })
    ).data!.id;
    const kb = (n: number) => 'x'.repeat(n * 1024);

    expect((await upload(asOwner, initiativeId, 'a.txt', kb(700))).status).toBe(201);
    expect((await upload(asOwner, other, 'b.txt', kb(400))).status).toBe(413);
    expect((await upload(asOwner, other, 'c.txt', kb(300))).status).toBe(201);
  });

  it('is closed to a non-member', async () => {
    const { asOwner, initiativeId } = await setupInitiative();
    const publicId = (await upload(asOwner, initiativeId, 'a.txt')).data!.id;
    const outsider = authedApi((await signUpTestUser()).cookie);

    expect((await outsider.initiatives({ initiativeId }).attachments.get()).status).toBe(404);
    expect((await upload(outsider, initiativeId, 'b.txt')).status).toBe(404);
    expect((await outsider['initiative-attachments']({ publicId }).delete()).status).toBe(404);
  });

  it('404s an attachment that does not exist', async () => {
    const { asOwner } = await setupInitiative();
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await asOwner['initiative-attachments']({ publicId: missing }).delete()).status).toBe(
      404,
    );
    expect((await api['initiative-attachments']({ publicId: missing }).raw.get()).status).toBe(404);
  });

  describe('requireAttachmentAuth', () => {
    it('requires initiative read access and revokes it immediately when a member is removed', async () => {
      const god = await signUpTestUser({ name: 'God' });
      const asGod = authedApi(god.cookie);
      const owner = await signUpTestUser({ name: 'Owner' });
      const asOwner = authedApi(owner.cookie);
      await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
      const created = await asOwner
        .projects({ projectKey: 'MKT' })
        .initiatives.post({ title: 'Private Roadmap' });
      const uploaded = await upload(asOwner, created.data!.id, 'plan.txt', 'roadmap-secret');
      const publicId = uploaded.data!.id;

      await asGod.god['storage-settings'].put({ requireAttachmentAuth: true });

      const anonRes = await api['initiative-attachments']({ publicId }).raw.get();
      expect(anonRes.status).toBe(401);
      expect(anonRes.response.headers.get('cache-control')).toBe('private, no-store');
      expect(anonRes.response.headers.get('vary')).toContain('Cookie');
      expect(anonRes.response.headers.get('vary')).toContain('X-Api-Key');
      expect(anonRes.response.headers.get('vary')).toContain('Authorization');

      const godRes = await asGod['initiative-attachments']({ publicId }).raw.get();
      expect(godRes.status).toBe(404);
      expect(godRes.response.headers.get('cache-control')).toBe('private, no-store');
      expect(godRes.response.headers.get('vary')).toContain('Cookie');

      const member = await signUpTestUser({ name: 'Member' });
      const asMember = authedApi(member.cookie);
      const invite = await asOwner
        .projects({ projectKey: 'MKT' })
        .invites.post({ email: member.email, role: 'member' });
      await asMember.invites({ token: invite.data!.token }).accept.post();

      const served = await asMember['initiative-attachments']({ publicId }).raw.get();
      expect(served.status).toBe(200);
      expect(String(served.data)).toBe('roadmap-secret');
      expect(served.response.headers.get('cache-control')).toBe('private, no-cache');
      expect(served.response.headers.get('vary')).toContain('Cookie');
      const etag = served.response.headers.get('etag')!;

      const key = await auth.api.createApiKey({
        body: { userId: member.userId, name: 'init-key' },
      });
      expect(
        (await apiKeyApi(key.key)['initiative-attachments']({ publicId }).raw.get()).status,
      ).toBe(200);

      await asOwner.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();
      expect((await asMember['initiative-attachments']({ publicId }).raw.get()).status).toBe(404);
      expect(
        (
          await authedApi(member.cookie, { 'if-none-match': etag })
            ['initiative-attachments']({
              publicId,
            })
            .raw.get()
        ).status,
      ).toBe(404);
      expect(
        (await apiKeyApi(key.key)['initiative-attachments']({ publicId }).raw.get()).status,
      ).toBe(404);
    });
  });
});
