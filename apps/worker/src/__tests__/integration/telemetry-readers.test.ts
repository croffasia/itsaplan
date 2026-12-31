import { beforeEach, describe, expect, it } from 'bun:test';
import { DrizzleQueryError, sql } from 'drizzle-orm';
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
    const undecryptable = { ciphertext: 'not-a-ciphertext', iv: 'not-an-iv', authTag: 'not-a-tag' };
    await db.insert(appSecret).values([
      {
        key: INSTANCE_EMAIL_SECRET_KEY,
        ...undecryptable,
        redacted: { resend: { enabled: true, hasApiKey: true } },
      },
      {
        key: TELEGRAM_BOT_SECRET_KEY,
        ...undecryptable,
        redacted: { enabled: true, hasBotToken: true },
      },
    ]);

    const { counts } = await readSnapshot();
    expect(counts.hasEmail).toBe(false);
    expect(counts.hasTelegramBot).toBe(false);
  });

  it('fails when a provider query fails, so the send is retried', async () => {
    // Only the readers select this column, so the rest of the snapshot still reads.
    await db.execute(sql`ALTER TABLE app_secret RENAME COLUMN ciphertext TO ciphertext_hidden`);
    try {
      await expect(readSnapshot()).rejects.toBeInstanceOf(DrizzleQueryError);
    } finally {
      await db.execute(sql`ALTER TABLE app_secret RENAME COLUMN ciphertext_hidden TO ciphertext`);
    }
  });
});
