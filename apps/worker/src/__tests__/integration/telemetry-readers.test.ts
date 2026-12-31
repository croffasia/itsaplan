import { beforeEach, describe, expect, it } from 'bun:test';
import {
  INSTANCE_EMAIL_SECRET_KEY,
  TELEGRAM_BOT_SECRET_KEY,
  appSecret,
  db,
  defaultInstanceEmailConfig,
  writeSecret,
} from '@repo/db';
import { readSnapshot } from '../../telemetry';

describe('readSnapshot instance providers', () => {
  // The suites that ran before this in the shared test database may leave a provider.
  beforeEach(async () => {
    await db.delete(appSecret);
  });

  it('reads email and the Telegram bot through the readers the senders use', async () => {
    // The redacted mirror is for the settings screen; the senders read the config itself.
    await writeSecret(
      INSTANCE_EMAIL_SECRET_KEY,
      { ...defaultInstanceEmailConfig(), resend: { enabled: true, apiKey: 're_test' } },
      {},
    );
    await writeSecret(
      TELEGRAM_BOT_SECRET_KEY,
      { enabled: true, botToken: '1:token', botUsername: 'bot' },
      {},
    );

    const { counts } = await readSnapshot();
    expect(counts.hasEmail).toBe(true);
    expect(counts.hasTelegramBot).toBe(true);
  });

  it('reports a provider whose config does not decrypt as off', async () => {
    await db.insert(appSecret).values({
      key: INSTANCE_EMAIL_SECRET_KEY,
      ciphertext: 'not-a-ciphertext',
      iv: 'not-an-iv',
      authTag: 'not-a-tag',
      redacted: { resend: { enabled: true, hasApiKey: true } },
    });

    const { counts } = await readSnapshot();
    expect(counts.hasEmail).toBe(false);
  });
});
