import { beforeEach, describe, expect, it } from 'bun:test';
import { auth } from '@repo/auth';
import { deleteAccount } from '#shared/account-deletion';
import { authedApi } from '#tests/helpers/app';
import { AVATAR_URL, avatarStatus, imageFile } from '#tests/helpers/avatars';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

describe('user avatar', () => {
  beforeEach(resetDb);

  it('stores an image, replaces it and removes it, deleting the old objects', async () => {
    const me = authedApi((await signUpTestUser()).cookie);

    const first = await me.me.avatar.post({ file: imageFile() });
    expect(first.status).toBe(200);
    expect(first.data!.image).toMatch(AVATAR_URL);
    expect((await me.me.get()).data).toMatchObject({ user: { image: first.data!.image } });
    expect(await avatarStatus(first.data!.image)).toBe(200);

    const second = await me.me.avatar.post({ file: imageFile('avatar.webp') });
    expect(second.status).toBe(200);
    expect(second.data!.image).not.toBe(first.data!.image);
    expect(await avatarStatus(first.data!.image)).toBe(404);

    expect((await me.me.avatar.delete()).status).toBe(204);
    expect((await me.me.get()).data).toMatchObject({ user: { image: null } });
    expect(await avatarStatus(second.data!.image)).toBe(404);
  });

  it('refuses an empty file and one that is not a raster image', async () => {
    const me = authedApi((await signUpTestUser()).cookie);

    for (const file of [
      imageFile('avatar.svg', '<svg/>'),
      imageFile('avatar.txt'),
      imageFile('avatar.png', ''),
    ]) {
      expect((await me.me.avatar.post({ file })).status).toBe(400);
    }
    expect((await me.me.get()).data).toMatchObject({ user: { image: null } });
  });

  it('keeps an object that another owner still shows', async () => {
    const owner = await signUpTestUser();
    const ownerApi = authedApi(owner.cookie);
    const shown = (
      await ownerApi.workspaces({ workspaceId: owner.workspaceId! }).avatar.post({
        file: imageFile(),
      })
    ).data!.image;
    const person = await signUpTestUser();
    // better-auth lets a person set their own image to any URL.
    await auth.api.updateUser({ body: { image: shown }, headers: { cookie: person.cookie } });

    expect((await authedApi(person.cookie).me.avatar.delete()).status).toBe(204);
    expect(await avatarStatus(shown)).toBe(200);
  });

  it('deletes the avatar with the account', async () => {
    const person = await signUpTestUser();
    const image = (await authedApi(person.cookie).me.avatar.post({ file: imageFile() })).data!
      .image;

    await deleteAccount(person.userId);
    expect(await avatarStatus(image)).toBe(404);
  });
});
