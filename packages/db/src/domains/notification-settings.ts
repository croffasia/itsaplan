import { eq, inArray, sql } from 'drizzle-orm';
import { decryptSecret, type EncryptedSecret } from '@repo/crypto';
import {
  hasEmailProvider,
  type EmailConfig,
  type ResendConfig,
  type SmtpConfig,
} from '@repo/mailer';
import { db, type DbExecutor } from '../client';
import { team, teamNotificationSetting, workspaceNotificationSetting } from '../schema/app';
import { getProjectEmailConfig } from './instance-email';
import {
  INSTANCE_BOT,
  getInstanceBotConfig,
  isInstanceBotUsable,
  telegramBotId,
} from './telegram-bot';

// The email provider and the Telegram bot notifications go through, stored encrypted as
// one JSON blob in workspace_notification_setting, or in team_notification_setting for a
// team that still has its own. Read by the api (settings, account linking, enqueue), the
// worker (send) and the bot (polling). The api owns the write, so a field added here has
// to be set there too.

interface TelegramConfig {
  enabled: boolean;
  // Sends through the bot of `botToken` instead of the instance's.
  own: boolean;
  botToken: string; // secret
  // Resolved from the token when it is saved. Empty on a team's token saved before that.
  botUsername: string;
}

// The stored, decrypted config. Secret fields carry the plaintext value; never returned
// over HTTP.
export interface NotificationConfig {
  // Send email through the instance provider. Carries no credentials: they belong to the
  // instance and are read at send time. SMTP or Resend enabled takes precedence.
  system: { enabled: boolean };
  smtp: SmtpConfig;
  resend: ResendConfig;
  // The From address of the SMTP or Resend provider above. Empty falls back to
  // EMAIL_FROM, then to the SMTP username.
  from: string;
  telegram: TelegramConfig;
}

// `level` says whose settings these are: the team's own, or those of its workspace.
export interface DeliveryConfig extends NotificationConfig {
  level: 'team' | 'workspace';
}

// What a workspace that saved nothing sends through: the instance's provider and bot.
export function defaultNotificationConfig(): NotificationConfig {
  return {
    system: { enabled: true },
    smtp: {
      enabled: false,
      host: '',
      port: 587,
      encryption: 'none',
      username: '',
      password: '',
      timeout: null,
    },
    resend: { enabled: false, apiKey: '' },
    from: '',
    telegram: { enabled: true, own: false, botToken: '', botUsername: '' },
  };
}

function decryptConfig(row: EncryptedSecret): NotificationConfig {
  const stored = JSON.parse(decryptSecret(row)) as NotificationConfig;
  const { own, botUsername } = stored.telegram as Partial<TelegramConfig>;
  return {
    // Merge over the default so a config written before a field was added stays valid.
    ...defaultNotificationConfig(),
    ...stored,
    telegram: {
      ...stored.telegram,
      // One written before this field sends through its own bot whenever it holds a token.
      own: own ?? stored.telegram.botToken.length > 0,
      botUsername: botUsername ?? '',
    },
  };
}

const teamSecret = {
  ciphertext: teamNotificationSetting.ciphertext,
  iv: teamNotificationSetting.iv,
  authTag: teamNotificationSetting.authTag,
};

const workspaceSecret = {
  ciphertext: workspaceNotificationSetting.ciphertext,
  iv: workspaceNotificationSetting.iv,
  authTag: workspaceNotificationSetting.authTag,
};

// The team's own settings, or null when it follows its workspace.
export async function readTeamNotificationConfig(
  teamId: number,
  executor: DbExecutor = db,
): Promise<NotificationConfig | null> {
  const [row] = await executor
    .select(teamSecret)
    .from(teamNotificationSetting)
    .where(eq(teamNotificationSetting.teamId, teamId));
  return row ? decryptConfig(row) : null;
}

// The workspace's settings, or null when it saved none.
export async function readWorkspaceNotificationConfig(
  workspaceId: number,
  executor: DbExecutor = db,
): Promise<NotificationConfig | null> {
  const [row] = await executor
    .select(workspaceSecret)
    .from(workspaceNotificationSetting)
    .where(eq(workspaceNotificationSetting.workspaceId, workspaceId));
  return row ? decryptConfig(row) : null;
}

// What each team's projects send through: the team's own settings while it has some,
// otherwise those of its workspace.
export async function getDeliveryConfigs(teamIds: number[]): Promise<Map<number, DeliveryConfig>> {
  if (teamIds.length === 0) return new Map();
  const rows = await db
    .select({ teamId: team.id, own: teamSecret, workspace: workspaceSecret })
    .from(team)
    .leftJoin(teamNotificationSetting, eq(teamNotificationSetting.teamId, team.id))
    .leftJoin(
      workspaceNotificationSetting,
      eq(workspaceNotificationSetting.workspaceId, team.workspaceId),
    )
    .where(inArray(team.id, teamIds));
  return new Map(
    rows.map(({ teamId, own, workspace }): [number, DeliveryConfig] => {
      if (own) return [teamId, { ...decryptConfig(own), level: 'team' }];
      const config = workspace ? decryptConfig(workspace) : defaultNotificationConfig();
      return [teamId, { ...config, level: 'workspace' }];
    }),
  );
}

export async function getDeliveryConfig(teamId: number): Promise<DeliveryConfig> {
  const configs = await getDeliveryConfigs([teamId]);
  return configs.get(teamId) ?? { ...defaultNotificationConfig(), level: 'workspace' };
}

// Whether a workspace's or a team's SMTP server must be on the public internet. Off in the
// core, where an internal mail relay is a normal setup. A build whose workspaces belong to
// strangers turns it on, so none of them reaches the network the instance runs in.
let publicSmtpOnly = false;

export function setPublicSmtpOnly(on: boolean): void {
  publicSmtpOnly = on;
}

export function isPublicSmtpOnly(): boolean {
  return publicSmtpOnly;
}

// The provider email goes out through, or null while there is none.
export async function deliveryEmailConfig(config: NotificationConfig): Promise<EmailConfig | null> {
  if (config.smtp.enabled || config.resend.enabled) {
    return hasEmailProvider(config) ? { ...config, publicSmtpOnly } : null;
  }
  return config.system.enabled ? getProjectEmailConfig() : null;
}

export interface TelegramSender {
  // The bot people are linked to, as in user_telegram_account.bot.
  bot: string;
  botToken: string; // secret
  botUsername: string;
}

// The bot Telegram messages go out through, or null while there is none.
export async function telegramSender(config: DeliveryConfig): Promise<TelegramSender | null> {
  const { enabled, own, botToken, botUsername } = config.telegram;
  if (!enabled) return null;
  if (!own) {
    const instance = await getInstanceBotConfig();
    return isInstanceBotUsable(instance) ? { bot: INSTANCE_BOT, ...instance } : null;
  }
  if (!botToken) return null;
  // People reach a team's own bot by linking the instance's and pressing Start in the
  // team's by themselves: the chat id is the same in both.
  const bot = config.level === 'team' ? INSTANCE_BOT : telegramBotId(botToken);
  return { bot, botToken, botUsername };
}

// The bots people can link to, each by its token with the `user_telegram_account.bot`
// values it answers for. One token can serve the instance and several workspaces.
export async function listTelegramBots(): Promise<Map<string, string[]>> {
  const [instance, rows] = await Promise.all([
    getInstanceBotConfig(),
    db
      .select(workspaceSecret)
      .from(workspaceNotificationSetting)
      .where(sql`(${workspaceNotificationSetting.redacted}->'telegram'->>'own')::boolean`),
  ]);
  const bots = new Map<string, string[]>();
  for (const { telegram } of rows.map(decryptConfig)) {
    if (telegram.enabled && telegram.botToken) {
      bots.set(telegram.botToken, [telegramBotId(telegram.botToken)]);
    }
  }
  if (isInstanceBotUsable(instance)) {
    bots.set(instance.botToken, [INSTANCE_BOT, ...(bots.get(instance.botToken) ?? [])]);
  }
  return bots;
}
