import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

type Client = ReturnType<typeof authedApi>;

async function setup() {
  const god = await signUpTestUser();
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const member = await signUpTestUser({ name: 'Member' });
  const invite = await api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: member.email, role: 'member' });
  const memberApi = authedApi(member.cookie);
  await memberApi.invites({ token: invite.data!.token }).accept.post();
  const page = (
    await api
      .projects({ projectKey: 'MKT' })
      .documents.post({ title: 'Brief', content: 'Goals\n\nShip on Monday' })
  ).data!;
  return {
    owner: { api, userId: owner.userId },
    member: { api: memberApi, userId: member.userId },
    outsider: authedApi(god.cookie),
    page,
  };
}

const edit = async (api: Client, documentId: number, version: number, content: string) =>
  (await api.documents({ documentId }).patch({ version, content })).data!;

const blocksOf = (json: Record<string, unknown>) =>
  (json.content as { content?: { text: string }[] }[]).map((node) =>
    (node.content ?? []).map((part) => part.text).join(''),
  );

describe('document changes', () => {
  beforeEach(resetDb);

  it('answers a page at two versions and who saved the versions between them', async () => {
    const { owner, member, page } = await setup();
    const edited = await edit(member.api, page.id, page.version, 'Goals\n\nShip on Friday');

    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version } });
    expect(changes.status).toBe(200);
    expect(changes.data).toMatchObject({
      from: { version: page.version, title: 'Brief' },
      to: { version: edited.version, title: 'Brief' },
      editors: [{ id: member.userId, name: 'Member' }],
    });
    expect(blocksOf(changes.data!.from.contentJson)).toEqual(['Goals', 'Ship on Monday']);
    expect(blocksOf(changes.data!.to.contentJson)).toEqual(['Goals', 'Ship on Friday']);

    const pinned = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version, to: page.version } });
    expect(pinned.data).toMatchObject({
      from: { version: page.version },
      to: { version: page.version },
      editors: [],
    });
  });

  it('refuses a comparison of a page the caller cannot open', async () => {
    const { outsider, page } = await setup();
    const changes = await outsider
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version } });
    expect(changes.status).toBe(403);
  });

  it('refuses a version below 1', async () => {
    const { owner, page } = await setup();
    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: 0 } });
    expect(changes.status).toBe(400);
  });

  it('tells a visitor what others saved since their last visit, once', async () => {
    const { owner, member, page } = await setup();
    const visit = () => member.api.documents({ documentId: page.id }).visit.post();

    expect((await visit()).data).toEqual({ unseen: null });
    const edited = await edit(owner.api, page.id, page.version, 'Goals\n\nShip on Friday');
    expect((await visit()).data).toEqual({
      unseen: {
        from: page.version,
        editors: [{ id: owner.userId, name: 'Owner', image: null }],
      },
    });
    expect((await visit()).data).toEqual({ unseen: null });

    await edit(member.api, page.id, edited.version, 'Goals\n\nShip on Sunday');
    expect((await visit()).data).toEqual({ unseen: null });
  });

  it('refuses a visit to a page the caller cannot open', async () => {
    const { outsider, page } = await setup();
    expect((await outsider.documents({ documentId: page.id }).visit.post()).status).toBe(403);
  });
});
