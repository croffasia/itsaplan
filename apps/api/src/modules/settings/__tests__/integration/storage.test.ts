import { describe, it, expect, beforeEach } from 'bun:test';
import { defaultStorageSettings } from '@repo/db';
import { authedApi } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// Every signed-in user reads the upload limits, because the upload UI shows them before a
// file is picked; only the instance owner changes them.

describe('storage settings', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('gives a plain user the default limits, then the ones the owner set', async () => {
    const god = authedApi((await signUpTestUser()).cookie);
    const user = authedApi((await signUpTestUser()).cookie);

    expect((await user.settings.storage.get()).data).toEqual(defaultStorageSettings());

    await god.god['storage-settings'].put({
      maxAttachmentMb: 10,
      attachmentMimeTypes: ['Image/PNG'],
    });

    expect((await user.settings.storage.get()).data).toEqual({
      ...defaultStorageSettings(),
      maxAttachmentMb: 10,
      attachmentMimeTypes: ['image/png'],
    });
  });
});
