import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, type Api } from '#tests/helpers/app';
import { AVATAR_URL, avatarStatus, imageFile } from '#tests/helpers/avatars';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// An owner and the team sign-up gave them.
async function setup() {
  const owner = await signUpTestUser();
  const ownerApi = authedApi(owner.cookie);
  const [team] = (await ownerApi.teams.get()).data!;
  return { owner, ownerApi, teamId: team!.id };
}

async function joinTeam(ownerApi: Api, teamId: number, role: 'manager' | 'member') {
  const person = await signUpTestUser({ team: false });
  const invite = await ownerApi.teams({ teamId }).invites.post({ email: person.email, role });
  const api = authedApi(person.cookie);
  await api.invites({ token: invite.data!.token }).accept.post();
  return api;
}

describe('team avatar', () => {
  beforeEach(resetDb);

  it('lets the owner upload, replace and remove it', async () => {
    const { ownerApi, teamId } = await setup();
    const team = ownerApi.teams({ teamId });

    const first = await team.avatar.post({ file: imageFile() });
    expect(first.status).toBe(200);
    expect(first.data!.image).toMatch(AVATAR_URL);
    expect((await team.get()).data).toMatchObject({ image: first.data!.image });
    expect((await ownerApi.teams.get()).data).toEqual([
      expect.objectContaining({ id: teamId, image: first.data!.image }),
    ]);
    expect(await avatarStatus(first.data!.image)).toBe(200);

    const second = await team.avatar.post({ file: imageFile('avatar.webp') });
    expect(second.status).toBe(200);
    expect((await team.get()).data).toMatchObject({ image: second.data!.image });
    expect(await avatarStatus(first.data!.image)).toBe(404);

    expect((await team.avatar.delete()).status).toBe(204);
    expect((await team.get()).data).toMatchObject({ image: null });
    expect(await avatarStatus(second.data!.image)).toBe(404);
  });

  it('shows on its projects, its invites and the initiatives it leads', async () => {
    const { ownerApi, teamId } = await setup();
    const team = ownerApi.teams({ teamId });
    const { image } = (await team.avatar.post({ file: imageFile() })).data!;

    const project = await team.projects.post({ key: 'MKT', name: 'Marketing' });
    expect(project.data).toMatchObject({ teamImage: image });
    const listed = (await ownerApi.projects.get()).data?.find((one) => one.key === 'MKT');
    expect(listed).toMatchObject({ teamImage: image });

    const invite = await team.invites.post({ email: 'someone@example.com', role: 'member' });
    expect((await ownerApi.invites({ token: invite.data!.token }).get()).data).toMatchObject({
      teamImage: image,
    });

    const initiative = await ownerApi
      .projects({ projectKey: 'MKT' })
      .initiatives.post({ title: 'Launch' });
    expect(initiative.data).toMatchObject({ team: { id: teamId, image } });
  });

  it('refuses a manager and a member', async () => {
    const { ownerApi, teamId } = await setup();

    for (const role of ['manager', 'member'] as const) {
      const team = (await joinTeam(ownerApi, teamId, role)).teams({ teamId });
      expect((await team.avatar.post({ file: imageFile() })).status).toBe(403);
      expect((await team.avatar.delete()).status).toBe(403);
    }
  });

  it('refuses an empty file and one that is not a raster image', async () => {
    const { ownerApi, teamId } = await setup();
    const team = ownerApi.teams({ teamId });

    for (const file of [
      imageFile('avatar.svg', '<svg/>'),
      imageFile('avatar.txt'),
      imageFile('avatar.png', ''),
    ]) {
      expect((await team.avatar.post({ file })).status).toBe(400);
    }
    expect((await team.get()).data).toMatchObject({ image: null });
  });

  it('deletes its avatar with the team', async () => {
    const { owner, ownerApi } = await setup();
    const created = await ownerApi.teams.post({
      name: 'Design',
      slug: 'design',
      workspaceId: owner.workspaceId!,
    });
    const team = ownerApi.teams({ teamId: created.data!.id });
    const image = (await team.avatar.post({ file: imageFile() })).data!.image;

    expect((await team.delete()).status).toBe(204);
    expect(await avatarStatus(image)).toBe(404);
  });
});
