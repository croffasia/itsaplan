import { db, defaultNotificationConfig, teamNotificationSetting } from '@repo/db';
import type { NotificationConfig } from '@repo/db';
import { encryptSecret } from '@repo/crypto';

// Gives a team notification settings of its own, which no route creates.
export async function ownTeamSettings(
  teamId: number,
  config: Partial<NotificationConfig> = {},
): Promise<void> {
  const full = { ...defaultNotificationConfig(), ...config };
  await db
    .insert(teamNotificationSetting)
    .values({ teamId, ...encryptSecret(JSON.stringify(full)), redacted: {} });
}
