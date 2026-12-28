import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi } from '#tests/helpers/app';
import { AVATAR_URL, avatarStatus, imageFile } from '#tests/helpers/avatars';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The instance owner's workspace, and a person in its team.
async function setup() {
  const owner = await signUpTestUser();
  const ownerApi = authedApi(owner.cookie);
  const [team] = (await ownerApi.teams.get()).data!;
  const person = await signUpTestUser({ team: false });
  const invite = await ownerApi
    .teams({ teamId: team!.id })
    .invites.post({ email: person.email, role: 'member' });
  const personApi = authedApi(person.cookie);
  await personApi.invites({ token: invite.data!.token }).accept.post();
  return { ownerApi, person, personApi, workspaceId: owner.workspaceId! };
}

describe('workspace avatar', () => {
  beforeEach(resetDb);

  it('lets an admin upload, replace and remove it', async () => {
    const { ownerApi, person, personApi, workspaceId } = await setup();
    await ownerApi.workspaces({ workspaceId }).managers.post({ userId: person.userId });
    const ws = personApi.workspaces({ workspaceId });

    const first = await ws.avatar.post({ file: imageFile() });
    expect(first.status).toBe(200);
    expect(first.data!.image).toMatch(AVATAR_URL);
    expect((await ws.get()).data).toMatchObject({ image: first.data!.image });
    expect((await ownerApi.workspaces.get()).data).toEqual([
      expect.objectContaining({ id: workspaceId, image: first.data!.image }),
    ]);
    expect(await avatarStatus(first.data!.image)).toBe(200);

    const second = await ws.avatar.post({ file: imageFile('avatar.webp') });
    expect(second.status).toBe(200);
    expect((await ws.get()).data).toMatchObject({ image: second.data!.image });
    expect(await avatarStatus(first.data!.image)).toBe(404);

    expect((await ws.avatar.delete()).status).toBe(204);
    expect((await ws.get()).data).toMatchObject({ image: null });
    expect(await avatarStatus(second.data!.image)).toBe(404);
  });

  it('answers 404 to somebody in its teams who does not manage it', async () => {
    const { personApi, workspaceId } = await setup();
    const ws = personApi.workspaces({ workspaceId });

    expect((await ws.avatar.post({ file: imageFile() })).status).toBe(404);
    expect((await ws.avatar.delete()).status).toBe(404);
  });

  it('refuses an empty file and one that is not a raster image', async () => {
    const { ownerApi, workspaceId } = await setup();
    const ws = ownerApi.workspaces({ workspaceId });

    for (const file of [
      imageFile('avatar.svg', '<svg/>'),
      imageFile('avatar.txt'),
      imageFile('avatar.png', ''),
    ]) {
      expect((await ws.avatar.post({ file })).status).toBe(400);
    }
    expect((await ws.get()).data).toMatchObject({ image: null });
  });

  it('deletes its avatar and those of its teams with it', async () => {
    await signUpTestUser();
    const person = authedApi((await signUpTestUser({ team: false })).cookie);
    const [own] = (await person.workspaces.get()).data!;
    const team = await person.teams.post({ name: 'Solo', slug: 'solo', workspaceId: own!.id });
    const ws = person.workspaces({ workspaceId: own!.id });
    const images = [
      (await ws.avatar.post({ file: imageFile() })).data!.image,
      (await person.teams({ teamId: team.data!.id }).avatar.post({ file: imageFile() })).data!
        .image,
    ];

    expect((await ws.delete()).status).toBe(204);
    for (const image of images) expect(await avatarStatus(image)).toBe(404);
  });
});
