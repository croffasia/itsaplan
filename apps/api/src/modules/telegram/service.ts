import {
  db,
  INSTANCE_BOT,
  project,
  projectMember,
  userTelegramAccount,
  writeSecret,
  getDeliveryConfigs,
  getInstanceBotConfig,
  isInstanceBotUsable,
  telegramBotId,
  telegramSender,
  TELEGRAM_BOT_SECRET_KEY,
  type InstanceBotConfig,
  type TelegramSender,
} from '@repo/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { HttpError, iso } from '#shared/lib';
import { outsideLockedWorkspaces } from '#shared/workspace-locks';

// The instance Telegram bot and the account links people make with it and with the own bots
// of workspaces.
//
// The instance bot sends for every workspace that set no bot of its own
// (notification-settings). Its token is a secret, so it lives encrypted in app_secret under
// 'telegram.bot' with a `redacted` mirror for the settings UI. The stored shape and its
// reader are in @repo/db, shared with the bot and the worker; what is here is the write
// side.
//
// A link is one row in user_telegram_account per user and bot: created with a one-time
// link_code here, redeemed by the bot when that code arrives as `/start <code>`.
// chat_id null means the link is still pending.

// How long a `/start` code stays valid. Long enough to switch to Telegram and press
// the button, short enough that an intercepted link is not useful later.
const LINK_CODE_TTL_MINUTES = 15;

// The config as returned to the client: the token replaced by a boolean telling
// whether one is stored.
export interface InstanceBotDto {
  enabled: boolean;
  botUsername: string;
  hasBotToken: boolean;
}

// A partial write. The token keeps its stored value when omitted or sent empty (a
// masked field the administrator did not edit).
export interface InstanceBotPatch {
  enabled?: boolean;
  botToken?: string;
}

function toBotDto(config: InstanceBotConfig): InstanceBotDto {
  return {
    enabled: config.enabled,
    botUsername: config.botUsername,
    hasBotToken: config.botToken.length > 0,
  };
}

export async function getInstanceBotSettings(): Promise<InstanceBotDto> {
  return toBotDto(await getInstanceBotConfig());
}

// Asks Telegram who the token belongs to. Doubles as validation: a bad token is
// rejected before it is stored, so whoever enters it finds out at save time rather
// than from silently undelivered notifications.
export async function fetchBotUsername(botToken: string): Promise<string> {
  // The number in it says which bot people are linked to, and the token goes into a path: one
  // like "1:/../bot2:x" would pass as bot 1 while Telegram answers for bot 2.
  if (!/^\d+:[\w-]+$/.test(botToken)) throw new HttpError(400, 'This is not a Telegram bot token');
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(400, 'Could not reach Telegram to verify the bot token');
  }
  if (!res.ok) throw new HttpError(400, 'Telegram rejected this bot token');
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    result?: { username?: string };
  } | null;
  const username = body?.ok ? body.result?.username : undefined;
  if (!username) throw new HttpError(400, 'Telegram rejected this bot token');
  return username;
}

export async function setInstanceBotSettings(patch: InstanceBotPatch): Promise<InstanceBotDto> {
  const current = await getInstanceBotConfig();
  const botToken = patch.botToken && patch.botToken.length > 0 ? patch.botToken : current.botToken;
  // Ask Telegram for the name only when there is something new to resolve: a token
  // that changed, or a stored one whose username was never recorded. An unchanged
  // token keeps the name already resolved for it, so saving an unrelated field does
  // not depend on Telegram being reachable.
  const needsLookup =
    botToken.length > 0 && (botToken !== current.botToken || current.botUsername.length === 0);
  const next: InstanceBotConfig = {
    enabled: patch.enabled ?? current.enabled,
    botToken,
    botUsername: needsLookup ? await fetchBotUsername(botToken) : current.botUsername,
  };
  const redacted = toBotDto(next);
  // A different bot can write only to people who press Start in it, so the links made with
  // the old one would show as connected while every delivery fails. A new token of the same
  // bot keeps them.
  const otherBot =
    current.botToken.length > 0 && telegramBotId(botToken) !== telegramBotId(current.botToken);
  await db.transaction(async (tx) => {
    await writeSecret(TELEGRAM_BOT_SECRET_KEY, next, redacted, tx);
    if (otherBot)
      await tx.delete(userTelegramAccount).where(eq(userTelegramAccount.bot, INSTANCE_BOT));
  });
  return redacted;
}

// ── Account links ─────────────────────────────────────────────────────────────

export interface TelegramAccountDto {
  bot: string;
  // Null for a bot that serves none of the user's projects any more.
  botUsername: string | null;
  // Whether a project of the user sends through this bot, so it can be connected.
  available: boolean;
  link: { username: string | null; firstName: string | null; linkedAt: string } | null;
}

// The bot each team's projects send through; a team with Telegram off is absent.
export async function telegramSendersByTeam(
  teamIds: number[],
): Promise<Map<number, TelegramSender>> {
  const configs = await getDeliveryConfigs(teamIds);
  const senders = await Promise.all(
    [...configs].map(async ([id, config]) => [id, await telegramSender(config)] as const),
  );
  return new Map(senders.flatMap(([id, sender]) => (sender ? [[id, sender] as const] : [])));
}

// The bots that serve the user's projects.
async function telegramBotsForUser(userId: string): Promise<Map<string, TelegramSender>> {
  const open = await outsideLockedWorkspaces(project.id);
  const rows = await db
    .selectDistinct({ teamId: project.teamId })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(and(eq(projectMember.userId, userId), isNull(project.archivedAt), open));
  const byTeam = await telegramSendersByTeam(rows.map((row) => row.teamId));
  const bots = new Map([...byTeam.values()].map((sender) => [sender.bot, sender]));
  if (!bots.has(INSTANCE_BOT)) return bots;
  // A team with a bot of its own is reached by linking the instance's.
  const instance = await getInstanceBotConfig();
  if (isInstanceBotUsable(instance)) bots.set(INSTANCE_BOT, { bot: INSTANCE_BOT, ...instance });
  else bots.delete(INSTANCE_BOT);
  return bots;
}

// The bots the user's projects send through, and those the user is still linked to while
// none of them does.
export async function getTelegramAccounts(userId: string): Promise<TelegramAccountDto[]> {
  const [served, rows] = await Promise.all([
    telegramBotsForUser(userId),
    db
      .select({
        bot: userTelegramAccount.bot,
        username: userTelegramAccount.username,
        firstName: userTelegramAccount.firstName,
        linkedAt: userTelegramAccount.linkedAt,
      })
      .from(userTelegramAccount)
      .where(eq(userTelegramAccount.userId, userId)),
  ]);
  const links = new Map(
    rows.flatMap(({ bot, linkedAt, ...name }) =>
      linkedAt ? [[bot, { ...name, linkedAt: iso(linkedAt) }] as const] : [],
    ),
  );
  return [...new Set([...served.keys(), ...links.keys()])].sort().map((bot) => ({
    bot,
    botUsername: served.get(bot)?.botUsername ?? null,
    available: served.has(bot),
    link: links.get(bot) ?? null,
  }));
}

// The chat ids of several users with one bot, for the notification enqueue path. Users
// with no completed link are absent from the map.
export async function getTelegramChatIds(
  userIds: string[],
  bot: string,
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: userTelegramAccount.userId, chatId: userTelegramAccount.chatId })
    .from(userTelegramAccount)
    .where(and(inArray(userTelegramAccount.userId, userIds), eq(userTelegramAccount.bot, bot)));
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.chatId) map.set(row.userId, row.chatId);
  }
  return map;
}

// Starts a link: mints a one-time code, stores it on the user's row for this bot and
// returns the address that hands it to the bot. An existing link is left in place until
// the new code is confirmed, so a failed re-link does not leave the user with none.
export async function startTelegramLink(
  userId: string,
  bot: string,
): Promise<{ url: string; expiresAt: string }> {
  const served = (await telegramBotsForUser(userId)).get(bot);
  if (!served) throw new HttpError(404, 'None of your projects sends through this Telegram bot');
  // base64url of 16 random bytes: 22 characters, all valid in a `/start` payload
  // (Telegram allows A-Z a-z 0-9 _ - up to 64 characters).
  const code = randomBytes(16).toString('base64url');
  const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MINUTES * 60_000);
  await db
    .insert(userTelegramAccount)
    .values({ userId, bot, linkCode: code, linkCodeExpiresAt: expiresAt })
    .onConflictDoUpdate({
      target: [userTelegramAccount.userId, userTelegramAccount.bot],
      set: { linkCode: code, linkCodeExpiresAt: expiresAt },
    });
  return {
    url: `https://t.me/${served.botUsername}?start=${code}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function unlinkTelegram(userId: string, bot: string): Promise<void> {
  await db
    .delete(userTelegramAccount)
    .where(and(eq(userTelegramAccount.userId, userId), eq(userTelegramAccount.bot, bot)));
}
