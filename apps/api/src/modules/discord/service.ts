import { randomBytes } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { trustedOrigins } from '@repo/auth';
import { encryptSecret } from '@repo/crypto';
import {
  db,
  discordLinkRequest,
  project,
  projectMember,
  team,
  userDiscordAccount,
  workspaceDiscordSetting,
  writeSecret,
  DISCORD_APP_SECRET_KEY,
  discordAppForProject,
  discordAppForWorkspace,
  getInstanceDiscordConfig,
  isDiscordAppUsable,
  readWorkspaceDiscordConfig,
  type DiscordApp,
  type InstanceDiscordConfig,
  type WorkspaceDiscordConfig,
} from '@repo/db';
import { HttpError, iso, pgErrorCode } from '#shared/lib';
import { outsideLockedWorkspaces } from '#shared/workspace-locks';

// Discord notifications. The instance application is set up in god mode, and a workspace
// may send through one of its own instead; the stored shapes and the reader that picks the
// application are in @repo/db, shared with the worker. What is here is the write side and
// the account connection. A member connects their Discord account with Discord OAuth
// through an application that serves one of their projects. A Discord user id is the same
// in every server, so a member keeps one connection.

const API = 'https://discord.com/api/v10';
const USER_AGENT = 'DiscordBot (https://itsaplan.dev, 1.0)';

// Long enough to approve the request in Discord, short enough that a leaked link is useless.
const LINK_TTL_MINUTES = 15;

// Where Discord sends the member back. Every application lists this address among its
// OAuth2 redirects.
function discordRedirectUrl(): string {
  return `${trustedOrigins[0]}/discord/connect`;
}

// An application as returned to the client: the secrets replaced by flags telling whether
// a value is stored.
export interface DiscordAppDto {
  hasBotToken: boolean;
  hasClientSecret: boolean;
  // The application the bot token belongs to; empty until a token is saved.
  applicationName: string;
  redirectUrl: string;
}

export interface InstanceDiscordDto extends DiscordAppDto {
  enabled: boolean;
}

export interface WorkspaceDiscordDto extends DiscordAppDto {
  enabled: boolean;
  own: boolean;
  // The instance application while it is set up and on, otherwise null.
  instanceApplicationName: string | null;
}

// A secret left out or sent empty keeps its stored value (a masked field nobody edited).
export interface DiscordAppPatch {
  botToken?: string;
  clientSecret?: string;
}

function appDto(app: DiscordApp): DiscordAppDto {
  return {
    hasBotToken: app.botToken.length > 0,
    hasClientSecret: app.clientSecret.length > 0,
    applicationName: app.applicationName,
    redirectUrl: discordRedirectUrl(),
  };
}

// Asks Discord which application a new bot token belongs to, so a wrong one is refused at
// save time rather than by deliveries that fail one by one. The application id is also the
// OAuth client id, so the administrator does not type it.
async function resolveBotToken(
  botToken: string,
): Promise<{ applicationId: string; applicationName: string }> {
  let res: Response;
  try {
    res = await fetch(`${API}/applications/@me`, {
      headers: { authorization: `Bot ${botToken}`, 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(400, 'Could not reach Discord to check the bot token. Try again');
  }
  if (res.status === 401) {
    throw new HttpError(
      400,
      'Discord does not accept this bot token. Copy it again from the Bot page of the application',
    );
  }
  const body = res.ok
    ? ((await res.json().catch(() => null)) as { id?: string; name?: string } | null)
    : null;
  if (!body?.id)
    throw new HttpError(400, 'Could not reach Discord to check the bot token. Try again');
  return { applicationId: body.id, applicationName: body.name ?? '' };
}

// Trades the application's id and secret for a token of the application itself. Discord
// refuses a wrong secret, or one of another application, with 401 invalid_client. The token
// is not used.
async function assertClientSecret(applicationId: string, clientSecret: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'user-agent': USER_AGENT },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope: 'identify',
        client_id: applicationId,
        client_secret: clientSecret,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(400, 'Could not reach Discord to check the client secret. Try again');
  }
  if (res.status === 401) {
    throw new HttpError(
      400,
      'Discord does not accept this client secret. Copy it again from the OAuth2 page of the application',
    );
  }
  if (!res.ok) {
    throw new HttpError(400, 'Could not reach Discord to check the client secret. Try again');
  }
}

// A secret saved before the bot token is checked once the token names its application.
async function applyAppPatch(current: DiscordApp, patch: DiscordAppPatch): Promise<DiscordApp> {
  const botToken = patch.botToken?.trim() || current.botToken;
  const clientSecret = patch.clientSecret?.trim() || current.clientSecret;
  const application =
    botToken === current.botToken
      ? { applicationId: current.applicationId, applicationName: current.applicationName }
      : await resolveBotToken(botToken);
  const changed = botToken !== current.botToken || clientSecret !== current.clientSecret;
  if (changed && application.applicationId && clientSecret) {
    await assertClientSecret(application.applicationId, clientSecret);
  }
  return { botToken, clientSecret, ...application };
}

// An application in use without one of its parts would offer a connection that leads nowhere.
function assertComplete(app: DiscordApp): void {
  if (!isDiscordAppUsable(app)) {
    throw new HttpError(400, 'Add the bot token and client secret first');
  }
}

export async function getInstanceDiscordSettings(): Promise<InstanceDiscordDto> {
  const config = await getInstanceDiscordConfig();
  return { enabled: config.enabled, ...appDto(config) };
}

export async function setInstanceDiscordSettings(
  patch: DiscordAppPatch & { enabled?: boolean },
): Promise<InstanceDiscordDto> {
  const current = await getInstanceDiscordConfig();
  const next: InstanceDiscordConfig = {
    enabled: patch.enabled ?? current.enabled,
    ...(await applyAppPatch(current, patch)),
  };
  if (next.enabled) assertComplete(next);
  const dto = { enabled: next.enabled, ...appDto(next) };
  await writeSecret(DISCORD_APP_SECRET_KEY, next, dto);
  return dto;
}

async function instanceApplicationName(): Promise<string | null> {
  const config = await getInstanceDiscordConfig();
  return config.enabled && isDiscordAppUsable(config) ? config.applicationName : null;
}

export async function getWorkspaceDiscordSettings(
  workspaceId: number,
): Promise<WorkspaceDiscordDto> {
  const config = await readWorkspaceDiscordConfig(workspaceId);
  return {
    enabled: config.enabled,
    own: config.own,
    ...appDto(config),
    instanceApplicationName: await instanceApplicationName(),
  };
}

export async function setWorkspaceDiscordSettings(
  workspaceId: number,
  patch: DiscordAppPatch & { enabled: boolean; own: boolean },
): Promise<WorkspaceDiscordDto> {
  const current = await readWorkspaceDiscordConfig(workspaceId);
  const next: WorkspaceDiscordConfig = {
    enabled: patch.enabled,
    own: patch.own,
    ...(await applyAppPatch(current, patch)),
  };
  if (next.enabled && next.own) assertComplete(next);
  const redacted = { enabled: next.enabled, own: next.own, ...appDto(next) };
  const row = { ...encryptSecret(JSON.stringify(next)), redacted };
  await db
    .insert(workspaceDiscordSetting)
    .values({ workspaceId, ...row })
    .onConflictDoUpdate({
      target: workspaceDiscordSetting.workspaceId,
      set: { ...row, updatedAt: sql`now()` },
    });
  return { ...redacted, instanceApplicationName: await instanceApplicationName() };
}

// ── Account connection ────────────────────────────────────────────────────────

export interface DiscordAccountDto {
  // Whether a project of the user sends to Discord, so the account can be connected.
  available: boolean;
  link: { username: string; name: string | null; linkedAt: string } | null;
}

// Whether each workspace sends to Discord; one with Discord off is absent.
export async function discordWorkspaces(workspaceIds: number[]): Promise<Set<number>> {
  const apps = await Promise.all(
    workspaceIds.map(async (id) => [id, await discordAppForWorkspace(id)] as const),
  );
  return new Set(apps.flatMap(([id, app]) => (app ? [id] : [])));
}

// An application that serves one of the user's projects, with that project. Any of them
// connects the account: the Discord user id is the same for all.
async function discordAppForUser(
  userId: string,
): Promise<{ app: DiscordApp; projectId: number } | null> {
  const open = await outsideLockedWorkspaces(project.id);
  const rows = await db
    .select({ workspaceId: team.workspaceId, projectId: sql<number>`min(${project.id})` })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(eq(projectMember.userId, userId), isNull(project.archivedAt), open))
    .groupBy(team.workspaceId)
    .orderBy(sql`min(${project.id})`);
  for (const { workspaceId, projectId } of rows) {
    const app = await discordAppForWorkspace(workspaceId);
    if (app) return { app, projectId };
  }
  return null;
}

export async function getDiscordAccount(userId: string): Promise<DiscordAccountDto> {
  const [served, [link]] = await Promise.all([
    discordAppForUser(userId),
    db
      .select({
        username: userDiscordAccount.username,
        name: userDiscordAccount.name,
        linkedAt: userDiscordAccount.linkedAt,
      })
      .from(userDiscordAccount)
      .where(eq(userDiscordAccount.userId, userId)),
  ]);
  return {
    available: served !== null,
    link: link ? { username: link.username, name: link.name, linkedAt: iso(link.linkedAt) } : null,
  };
}

// Starts a connection and returns the Discord authorization address. A connection already
// in place stays until Discord confirms the new one.
export async function startDiscordLink(userId: string): Promise<string> {
  const served = await discordAppForUser(userId);
  if (!served) throw new HttpError(404, 'None of your projects sends to Discord');
  const { app, projectId } = served;
  const code = randomBytes(16).toString('base64url');
  const expiresAt = new Date(Date.now() + LINK_TTL_MINUTES * 60_000);
  await db
    .insert(discordLinkRequest)
    .values({ code, userId, projectId, expiresAt })
    .onConflictDoUpdate({ target: discordLinkRequest.userId, set: { code, projectId, expiresAt } });
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: app.applicationId,
    scope: 'identify',
    state: code,
    redirect_uri: discordRedirectUrl(),
  });
  return `https://discord.com/oauth2/authorize?${params}`;
}

interface DiscordUser {
  id?: string;
  username?: string;
  global_name?: string | null;
}

// Trades the code for a token, then reads whose account it is. The token is used for
// that one read and not stored.
async function readAuthorizedUser(app: DiscordApp, code: string): Promise<DiscordUser> {
  try {
    const tokenRes = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'user-agent': USER_AGENT },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: discordRedirectUrl(),
        client_id: app.applicationId,
        client_secret: app.clientSecret,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const token = tokenRes.ok ? ((await tokenRes.json()) as { access_token?: string }) : null;
    if (!token?.access_token) {
      throw new HttpError(400, 'Discord did not confirm the connection. Try again');
    }
    const userRes = await fetch(`${API}/users/@me`, {
      headers: { authorization: `Bearer ${token.access_token}`, 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
    if (!userRes.ok) throw new HttpError(400, 'Discord did not confirm the connection. Try again');
    return (await userRes.json()) as DiscordUser;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Could not reach Discord. Try again');
  }
}

// Completes a connection with what Discord sent back, for the user who started it.
export async function completeDiscordLink(
  userId: string,
  code: string,
  state: string,
): Promise<void> {
  // Used once, and only by the account that started it: a link from someone else's
  // browser cannot attach their Discord account to this one.
  const [request] = await db
    .delete(discordLinkRequest)
    .where(and(eq(discordLinkRequest.code, state), eq(discordLinkRequest.userId, userId)))
    .returning();
  if (!request) {
    // One request per account: a newer one replaces it and a completed one is deleted, so a
    // state still stored belongs to someone else.
    const [other] = await db
      .select({ userId: discordLinkRequest.userId })
      .from(discordLinkRequest)
      .where(eq(discordLinkRequest.code, state));
    throw new HttpError(
      404,
      other
        ? 'This Discord connection was started from another account. Connect again from your notification settings'
        : 'This Discord connection was replaced by a newer one or already used. Connect again from your notification settings',
    );
  }
  if (request.expiresAt.getTime() < Date.now()) {
    throw new HttpError(
      400,
      'This Discord connection has expired. Connect again from your notification settings',
    );
  }
  const app = await discordAppForProject(request.projectId);
  if (!app) throw new HttpError(400, "Discord is not set up for this project's workspace");

  const discordUser = await readAuthorizedUser(app, code);
  if (!discordUser.id || !discordUser.username) {
    throw new HttpError(400, 'Discord did not confirm the connection. Try again');
  }
  const discordUserId = discordUser.id;
  const values = {
    discordUserId,
    username: discordUser.username,
    name: discordUser.global_name ?? null,
  };
  try {
    await db.transaction(async (tx) => {
      // Discord has just confirmed this person signs in as that Discord account, so a
      // connection of it to another account moves here.
      await tx
        .delete(userDiscordAccount)
        .where(eq(userDiscordAccount.discordUserId, discordUserId));
      await tx
        .insert(userDiscordAccount)
        .values({ userId, ...values })
        .onConflictDoUpdate({
          target: userDiscordAccount.userId,
          set: { ...values, linkedAt: sql`now()` },
        });
    });
  } catch (err) {
    // Two accounts connecting the same Discord account at the same moment.
    if (pgErrorCode(err) === '23505') {
      throw new HttpError(409, 'This Discord account is already connected to another user');
    }
    throw err;
  }
}

export async function unlinkDiscord(userId: string): Promise<void> {
  await db.delete(userDiscordAccount).where(eq(userDiscordAccount.userId, userId));
}

// The Discord user ids of several users, for the notification enqueue path. Users with no
// connection are absent from the map.
export async function getDiscordUserIds(userIds: string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: userDiscordAccount.userId, discordUserId: userDiscordAccount.discordUserId })
    .from(userDiscordAccount)
    .where(inArray(userDiscordAccount.userId, userIds));
  return new Map(rows.map((r) => [r.userId, r.discordUserId]));
}
