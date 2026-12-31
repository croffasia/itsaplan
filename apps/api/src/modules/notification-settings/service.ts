import { isDeepStrictEqual } from 'node:util';
import {
  db,
  INSTANCE_BOT,
  project,
  projectMember,
  team,
  teamNotificationSetting,
  userTelegramAccount,
  workspace,
  workspaceNotificationSetting,
  defaultNotificationConfig,
  getInstanceBotConfig,
  getProjectEmailConfig,
  isInstanceBotUsable,
  isPublicSmtpOnly,
  readTeamNotificationConfig,
  readWorkspaceNotificationConfig,
  telegramBotId,
  type DbExecutor,
  type NotificationConfig,
} from '@repo/db';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { encryptSecret } from '@repo/crypto';
import { sameSmtpAccount, senderAddress, SMTP_TIMEOUT_MAX_SECONDS } from '@repo/mailer';
import { resolvePublicHost, UrlNotAllowedError } from '@repo/net';
import { HttpError } from '#shared/lib';
import { teamRef } from '#modules/teams/ref';
import { fetchBotUsername } from '#modules/telegram/service';

// The settings UI over the outbound channels: SMTP or Resend for email, a Telegram bot. A
// workspace's settings serve every team of it, except a team that still has settings of its
// own: those are edited or given up, never created. The stored shape and the decrypting
// readers live in @repo/db (the worker sends with them); what is here is the redacted view
// the UI reads, the partial write, and the validation. The plaintext config is never
// returned over HTTP. Which events reach a given member is a per-user choice held in
// notification-preferences, not here.

// SMTP transport encryption. 'none' is plain (STARTTLS is negotiated by the
// sender when offered); 'ssl' is implicit TLS; 'tls' forces STARTTLS.
export const ENCRYPTION_MODES = ['none', 'ssl', 'tls'] as const;
export type EncryptionMode = (typeof ENCRYPTION_MODES)[number];

// The config as returned to the client: every secret replaced by a boolean
// telling whether a value is stored. Non-secret fields are verbatim, except a
// timeout above the limit, shown at the limit.
export interface NotificationSettingsDto {
  system: { enabled: boolean };
  smtp: {
    enabled: boolean;
    host: string;
    port: number | null;
    encryption: EncryptionMode;
    username: string;
    hasPassword: boolean;
    timeout: number | null;
  };
  resend: { enabled: boolean; hasApiKey: boolean };
  from: string;
  // `own` sends through the bot of the stored token instead of the instance's.
  telegram: { enabled: boolean; own: boolean; hasBotToken: boolean; botUsername: string };
}

// A partial write. Each section, when present, replaces that section's non-secret
// fields; secret fields are optional and keep their stored value when left out or
// sent empty (a masked field the user did not edit), the SMTP password only for the same
// server, encryption and username. A channel is turned off with its `enabled` flag rather than by
// clearing the secret.
export interface NotificationSettingsPatch {
  system?: { enabled: boolean };
  smtp?: {
    enabled: boolean;
    host: string;
    port: number | null;
    encryption: EncryptionMode;
    username: string;
    password?: string;
    timeout: number | null;
  };
  resend?: { enabled: boolean; apiKey?: string };
  from?: string;
  // Without `own`, a stored token is what turns the own bot on.
  telegram?: { enabled: boolean; own?: boolean; botToken?: string };
}

function toDto(config: NotificationConfig): NotificationSettingsDto {
  return {
    system: { enabled: config.system.enabled },
    smtp: {
      enabled: config.smtp.enabled,
      host: config.smtp.host,
      port: config.smtp.port,
      encryption: config.smtp.encryption,
      username: config.smtp.username,
      hasPassword: config.smtp.password.length > 0,
      // A longer timeout saved before the limit would make every save of this form fail.
      timeout:
        config.smtp.timeout === null
          ? null
          : Math.min(config.smtp.timeout, SMTP_TIMEOUT_MAX_SECONDS),
    },
    resend: { enabled: config.resend.enabled, hasApiKey: config.resend.apiKey.length > 0 },
    from: config.from,
    telegram: {
      enabled: config.telegram.enabled,
      own: config.telegram.own,
      hasBotToken: config.telegram.botToken.length > 0,
      botUsername: config.telegram.botUsername,
    },
  };
}

// A secret patch value: use the new value only when the caller sent a non-empty
// string; an omitted or empty field keeps the stored secret.
function mergeSecret(current: string, next: string | undefined): string {
  return next && next.length > 0 ? next : current;
}

type TelegramConfig = NotificationConfig['telegram'];

// A token is checked with Telegram before it is turned on, which also gives the name for the
// link people connect through.
async function applyTelegramPatch(
  current: TelegramConfig,
  patch: NonNullable<NotificationSettingsPatch['telegram']>,
): Promise<TelegramConfig> {
  const botToken = mergeSecret(current.botToken, patch.botToken?.trim());
  // Without a choice of bot a new token turns its own bot on, and anything else keeps the bot.
  const own = patch.own ?? (patch.botToken?.trim() ? true : current.own);
  if (patch.enabled && own && !botToken) throw new HttpError(400, 'Add the bot token first');
  const known = botToken === current.botToken ? current.botUsername : '';
  const botUsername = patch.enabled && own && !known ? await fetchBotUsername(botToken) : known;
  return { enabled: patch.enabled, own, botToken, botUsername };
}

// The sections a patch changes, checked, with the stored secrets it leaves out. The checks ask
// DNS and Telegram, which takes seconds, so the caller writes these sections over what is
// stored by then, not over `current`.
async function changedSections(
  current: NotificationConfig,
  patch: NotificationSettingsPatch,
): Promise<Partial<NotificationConfig>> {
  const next: Partial<NotificationConfig> = {};
  if (patch.system) next.system = { enabled: patch.system.enabled };
  if (patch.smtp) {
    const account = {
      host: patch.smtp.host.trim(),
      port: patch.smtp.port,
      encryption: patch.smtp.encryption,
      username: patch.smtp.username.trim(),
    };
    const stored = sameSmtpAccount(current.smtp, account) ? current.smtp.password : '';
    next.smtp = {
      ...account,
      enabled: patch.smtp.enabled,
      password: mergeSecret(stored, patch.smtp.password),
      timeout: patch.smtp.timeout,
    };
  }
  if (patch.resend) {
    next.resend = {
      enabled: patch.resend.enabled,
      apiKey: mergeSecret(current.resend.apiKey, patch.resend.apiKey),
    };
  }
  if (patch.from !== undefined) next.from = patch.from.trim();
  if (patch.system || patch.smtp || patch.resend || patch.from !== undefined) {
    await assertEmailSendable({ ...current, ...next });
  }
  if (patch.telegram) next.telegram = await applyTelegramPatch(current.telegram, patch.telegram);
  return next;
}

// An enabled provider with no usable credentials drops every message in the delivery
// path without reporting an error. Checked on the merged config, so a save that leaves
// a stored secret untouched passes.
async function assertEmailSendable(config: NotificationConfig): Promise<void> {
  if (config.smtp.enabled) {
    if (config.smtp.host.length === 0) throw new HttpError(400, 'SMTP host is required');
    if (config.smtp.username.length > 0 && config.smtp.password.length === 0) {
      throw new HttpError(400, 'SMTP password is required for this username');
    }
    if (isPublicSmtpOnly()) await assertPublicSmtpHost(config.smtp.host);
  }
  if (config.resend.enabled && config.resend.apiKey.length === 0) {
    throw new HttpError(400, 'A Resend API key is required');
  }
  if ((config.smtp.enabled || config.resend.enabled) && !senderAddress(config)) {
    throw new HttpError(400, 'A From address is required');
  }
}

async function assertPublicSmtpHost(host: string): Promise<void> {
  try {
    await resolvePublicHost(host);
  } catch (err) {
    if (!(err instanceof UrlNotAllowedError)) throw err;
    throw new HttpError(400, 'The SMTP host must be a mail server on the public internet');
  }
}

function storedValues(config: NotificationConfig) {
  return { ...encryptSecret(JSON.stringify(config)), redacted: toDto(config) };
}

// Email providers share a sender and can keep stored credentials. A channel checked
// before the lock cannot overwrite a newer configuration of that channel.
function checkedValues(
  current: NotificationConfig,
  stored: NotificationConfig,
  changed: Partial<NotificationConfig>,
) {
  const { telegram: oldBot, ...oldEmail } = current;
  const { telegram: bot, ...email } = stored;
  const { telegram, ...emailPatch } = changed;
  if (
    (telegram && !isDeepStrictEqual(bot, oldBot)) ||
    (Object.keys(emailPatch).length && !isDeepStrictEqual(email, oldEmail))
  ) {
    throw new HttpError(409, 'Notification settings have just changed. Try again');
  }
  return storedValues({ ...stored, ...changed });
}

// ── Team ──────────────────────────────────────────────────────────────────────

async function requireTeamConfig(
  teamId: number,
  executor?: DbExecutor,
): Promise<NotificationConfig> {
  const config = await readTeamNotificationConfig(teamId, executor);
  if (!config) {
    throw new HttpError(404, 'This team uses the notification settings of its workspace');
  }
  return config;
}

async function withInstanceEmail(dto: NotificationSettingsDto) {
  return { ...dto, systemAvailable: (await getProjectEmailConfig()) !== null };
}

export async function getTeamNotificationSettings(teamId: number) {
  return withInstanceEmail(toDto(await requireTeamConfig(teamId)));
}

export async function setTeamNotificationSettings(
  teamId: number,
  patch: NotificationSettingsPatch,
) {
  const current = await requireTeamConfig(teamId);
  const changed = await changedSections(current, patch);
  const values = await db.transaction(async (tx) => {
    await lockTeamSettings(tx, teamId);
    const next = checkedValues(current, await requireTeamConfig(teamId, tx), changed);
    await tx
      .update(teamNotificationSetting)
      .set({ ...next, updatedAt: sql`now()` })
      .where(eq(teamNotificationSetting.teamId, teamId));
    return next;
  });
  return withInstanceEmail(values.redacted);
}

// Gives up the team's own settings, so its projects follow the workspace.
export async function removeTeamNotificationSettings(teamId: number): Promise<void> {
  await db.transaction(async (tx) => {
    const config = await readTeamNotificationConfig(teamId, tx);
    if (!config) return;
    await tx.delete(teamNotificationSetting).where(eq(teamNotificationSetting.teamId, teamId));
    const bot = ownBot(config);
    if (!bot) return;
    const [ofWorkspace] = await tx
      .select({ id: team.workspaceId })
      .from(team)
      .where(eq(team.id, teamId));
    const next = ofWorkspace && (await readWorkspaceNotificationConfig(ofWorkspace.id, tx));
    if (next && ownBot(next) === bot) await linkTeamToBot(tx, teamId, bot);
  });
}

async function lockTeamSettings(tx: DbExecutor, teamId: number): Promise<void> {
  await tx
    .select({ teamId: teamNotificationSetting.teamId })
    .from(teamNotificationSetting)
    .where(eq(teamNotificationSetting.teamId, teamId))
    .for('update');
}

// The bot a config sends through when that is one of its own.
function ownBot({ telegram }: NotificationConfig): string | null {
  return telegram.enabled && telegram.own ? telegramBotId(telegram.botToken) : null;
}

// A team's own bot writes to the people linked to the instance bot. Once the bot is the
// workspace's it writes to those linked to it, so everyone in the team's projects is linked to
// it as well.
async function linkTeamToBot(tx: DbExecutor, teamId: number, bot: string): Promise<void> {
  const links = await tx
    .selectDistinct({
      userId: userTelegramAccount.userId,
      chatId: userTelegramAccount.chatId,
      username: userTelegramAccount.username,
      firstName: userTelegramAccount.firstName,
      linkedAt: userTelegramAccount.linkedAt,
    })
    .from(userTelegramAccount)
    .innerJoin(projectMember, eq(projectMember.userId, userTelegramAccount.userId))
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(
        eq(project.teamId, teamId),
        eq(userTelegramAccount.bot, INSTANCE_BOT),
        isNotNull(userTelegramAccount.chatId),
      ),
    );
  if (links.length === 0) return;
  await tx
    .insert(userTelegramAccount)
    .values(links.map((link) => ({ ...link, bot })))
    .onConflictDoNothing();
}

// ── Workspace ─────────────────────────────────────────────────────────────────

// The teams of the workspace that still send through settings of their own.
async function teamsWithOwnSettings(workspaceId: number) {
  const rows = await db
    .select({ id: team.id, name: team.name, slug: team.slug })
    .from(teamNotificationSetting)
    .innerJoin(team, eq(team.id, teamNotificationSetting.teamId))
    .where(eq(team.workspaceId, workspaceId))
    .orderBy(sql`lower(${team.name})`, team.id);
  return rows.map((row) => ({ id: row.id, name: row.name, ref: teamRef(row) }));
}

export async function getWorkspaceNotificationSettings(workspaceId: number) {
  const [config, instanceBot, teams] = await Promise.all([
    readWorkspaceNotificationConfig(workspaceId),
    getInstanceBotConfig(),
    teamsWithOwnSettings(workspaceId),
  ]);
  return {
    ...(await withInstanceEmail(toDto(config ?? defaultNotificationConfig()))),
    instanceBotUsername: isInstanceBotUsable(instanceBot) ? instanceBot.botUsername : null,
    saved: config !== null,
    teams,
  };
}

export async function setWorkspaceNotificationSettings(
  workspaceId: number,
  patch: NotificationSettingsPatch,
) {
  const current =
    (await readWorkspaceNotificationConfig(workspaceId)) ?? defaultNotificationConfig();
  const changed = await changedSections(current, patch);
  await db.transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const stored = await readWorkspaceNotificationConfig(workspaceId, tx);
    const values = checkedValues(current, stored ?? defaultNotificationConfig(), changed);
    await tx
      .insert(workspaceNotificationSetting)
      .values({ workspaceId, ...values })
      .onConflictDoUpdate({
        target: workspaceNotificationSetting.workspaceId,
        set: { ...values, updatedAt: sql`now()` },
      });
  });
  return getWorkspaceNotificationSettings(workspaceId);
}

// The workspace itself, as one that saved no settings has no row of them to lock.
async function lockWorkspace(tx: DbExecutor, workspaceId: number): Promise<void> {
  await tx
    .select({ id: workspace.id })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .for('no key update');
}

// Makes a team's own settings the workspace's, secrets included, while the workspace has
// saved none.
export async function moveTeamNotificationSettings(workspaceId: number, teamId: number) {
  const [inWorkspace] = await db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.id, teamId), eq(team.workspaceId, workspaceId)));
  const config = inWorkspace ? await readTeamNotificationConfig(teamId) : null;
  if (!config) throw new HttpError(404, 'This team has no notification settings of its own');
  await assertEmailSendable(config);
  const bot = ownBot(config);
  const botUsername =
    bot && !config.telegram.botUsername
      ? await fetchBotUsername(config.telegram.botToken)
      : config.telegram.botUsername;
  const values = storedValues({ ...config, telegram: { ...config.telegram, botUsername } });

  await db.transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await lockTeamSettings(tx, teamId);
    if (!isDeepStrictEqual(await readTeamNotificationConfig(teamId, tx), config)) {
      throw new HttpError(409, "The team's settings have just changed. Try again");
    }
    const [moved] = await tx
      .insert(workspaceNotificationSetting)
      .values({ workspaceId, ...values })
      .onConflictDoNothing()
      .returning({ workspaceId: workspaceNotificationSetting.workspaceId });
    if (!moved) throw new HttpError(409, 'The workspace already has notification settings');
    await tx.delete(teamNotificationSetting).where(eq(teamNotificationSetting.teamId, teamId));
    if (bot) await linkTeamToBot(tx, teamId, bot);
  });
  return getWorkspaceNotificationSettings(workspaceId);
}
