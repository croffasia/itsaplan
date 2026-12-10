import {
  appSecret,
  db,
  mattermostChannelLink,
  project,
  readSecret,
  team,
  user,
  workspaceMattermost,
  writeSecret,
} from '@repo/db';
import { decryptSecret, encryptSecret } from '@repo/crypto';
import { and, eq, notExists } from 'drizzle-orm';
import { HttpError, iso, pgErrorCode } from '#shared/lib';
import {
  asHttpError,
  getMe,
  listBotChannels,
  normalizeServerUrl,
  type ChannelOption,
  type MattermostServer,
} from './client';

export interface MattermostLink {
  id: number;
  projectId: number;
  projectName: string;
  channelId: string;
  channelName: string;
  events: string[];
  createdAt: string;
}

export interface MattermostConnection {
  server: MattermostServer;
  botUserId: string;
  matchByEmail: boolean;
  // The person's token that makes the agents' bots, null when the workspace has none.
  admin: MattermostServer | null;
}

// The server god mode sets in app_secret. A workspace with no server of its own posts
// through it.
const INSTANCE_KEY = 'mattermost.server';

interface InstanceServer {
  serverUrl: string;
  token: string;
  botUserId: string;
  botUsername: string;
  matchByEmail: boolean;
  updatedAt: string;
}

const readInstance = () => readSecret<InstanceServer>(INSTANCE_KEY);

async function ownConnection(workspaceId: number): Promise<MattermostConnection | null> {
  const [row] = await db
    .select()
    .from(workspaceMattermost)
    .where(eq(workspaceMattermost.workspaceId, workspaceId));
  if (!row) return null;
  return {
    server: { serverUrl: row.serverUrl, token: decryptSecret(row) },
    botUserId: row.botUserId,
    matchByEmail: row.matchByEmail,
    admin: adminOf(row),
  };
}

function adminOf(row: typeof workspaceMattermost.$inferSelect): MattermostServer | null {
  if (!row.adminCiphertext || !row.adminIv || !row.adminAuthTag) return null;
  const token = decryptSecret({
    ciphertext: row.adminCiphertext,
    iv: row.adminIv,
    authTag: row.adminAuthTag,
  });
  return { serverUrl: row.serverUrl, token };
}

// The workspace's own server, or the instance's.
export async function connectionOf(workspaceId: number): Promise<MattermostConnection | null> {
  const own = await ownConnection(workspaceId);
  if (own) return own;
  const instance = await readInstance();
  if (!instance) return null;
  return {
    server: { serverUrl: instance.serverUrl, token: instance.token },
    botUserId: instance.botUserId,
    matchByEmail: instance.matchByEmail,
    admin: null,
  };
}

async function requireConnection(workspaceId: number): Promise<MattermostConnection> {
  const connection = await connectionOf(workspaceId);
  if (!connection) throw new HttpError(409, 'Connect a Mattermost server first');
  return connection;
}

function workspaceProjects(workspaceId: number) {
  return db
    .select({ id: project.id, name: project.name, teamName: team.name })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(team.workspaceId, workspaceId))
    .orderBy(project.name);
}

async function listLinks(workspaceId: number): Promise<MattermostLink[]> {
  const rows = await db
    .select({
      id: mattermostChannelLink.id,
      projectId: mattermostChannelLink.projectId,
      projectName: project.name,
      channelId: mattermostChannelLink.channelId,
      channelName: mattermostChannelLink.channelName,
      events: mattermostChannelLink.events,
      createdAt: mattermostChannelLink.createdAt,
    })
    .from(mattermostChannelLink)
    .innerJoin(project, eq(project.id, mattermostChannelLink.projectId))
    .where(eq(mattermostChannelLink.workspaceId, workspaceId))
    .orderBy(project.name, mattermostChannelLink.channelName);
  return rows.map((row) => ({ ...row, createdAt: iso(row.createdAt) }));
}

export async function getMattermostSettings(workspaceId: number) {
  const [[row], links, projects, instance] = await Promise.all([
    db
      .select({
        serverUrl: workspaceMattermost.serverUrl,
        botUsername: workspaceMattermost.botUsername,
        matchByEmail: workspaceMattermost.matchByEmail,
        adminUsername: workspaceMattermost.adminUsername,
        updatedAt: workspaceMattermost.updatedAt,
      })
      .from(workspaceMattermost)
      .where(eq(workspaceMattermost.workspaceId, workspaceId)),
    listLinks(workspaceId),
    workspaceProjects(workspaceId),
    readInstance(),
  ]);
  return {
    connection: row ? { ...row, updatedAt: iso(row.updatedAt) } : null,
    instance: instance
      ? { serverUrl: instance.serverUrl, botUsername: instance.botUsername }
      : null,
    links,
    projects,
  };
}

function parseServerUrl(raw: string): string {
  try {
    return normalizeServerUrl(raw);
  } catch {
    throw new HttpError(400, 'The server URL is not a valid URL');
  }
}

// Checks a token against the server and returns its bot. A token can be left out while the
// server stays the same: the stored one is checked again.
async function verifyBot(
  serverUrl: string,
  token: string | undefined,
  stored: MattermostServer | null,
) {
  const kept = token ?? (stored?.serverUrl === serverUrl ? stored.token : null);
  if (!kept) throw new HttpError(400, 'Enter the bot access token');
  const me = await getMe({ serverUrl, token: kept }).catch(asHttpError);
  if (!me.is_bot) throw new HttpError(400, 'The token belongs to a person, not a bot account');
  return { token: kept, botUserId: me.id, botUsername: me.username };
}

// The person whose token makes the agents' bots. Undefined keeps the stored token while the
// server stays the same, null removes it.
async function verifyAdmin(
  serverUrl: string,
  token: string | null | undefined,
  stored: MattermostConnection | null,
) {
  if (token === null) return null;
  if (token === undefined) {
    const kept = stored?.server.serverUrl === serverUrl ? stored.admin : null;
    if (!kept) return null;
    const me = await getMe(kept).catch(asHttpError);
    return { token: kept.token, username: me.username };
  }
  const me = await getMe({ serverUrl, token }).catch(asHttpError);
  if (me.is_bot)
    throw new HttpError(400, 'The admin token belongs to a bot: Mattermost lets no bot make bots');
  return { token, username: me.username };
}

function adminColumns(admin: { token: string; username: string } | null) {
  if (!admin)
    return { adminUsername: null, adminCiphertext: null, adminIv: null, adminAuthTag: null };
  const { ciphertext, iv, authTag } = encryptSecret(admin.token);
  return {
    adminUsername: admin.username,
    adminCiphertext: ciphertext,
    adminIv: iv,
    adminAuthTag: authTag,
  };
}

// Channel ids belong to one server: a link to another server's channel posts nowhere. So a
// workspace that changes the server it posts through loses its links.
export async function setMattermostConnection(
  workspaceId: number,
  body: { serverUrl: string; token?: string; adminToken?: string | null; matchByEmail: boolean },
) {
  const serverUrl = parseServerUrl(body.serverUrl);
  const own = await ownConnection(workspaceId);
  const used = own ?? (await connectionOf(workspaceId));
  const bot = await verifyBot(serverUrl, body.token, own?.server ?? null);
  const admin = await verifyAdmin(serverUrl, body.adminToken, own);
  const values = {
    serverUrl,
    botUserId: bot.botUserId,
    botUsername: bot.botUsername,
    ...encryptSecret(bot.token),
    matchByEmail: body.matchByEmail,
    ...adminColumns(admin),
    updatedAt: new Date(),
  };
  await db.transaction(async (tx) => {
    if (used && used.server.serverUrl !== serverUrl)
      await tx
        .delete(mattermostChannelLink)
        .where(eq(mattermostChannelLink.workspaceId, workspaceId));
    await tx
      .insert(workspaceMattermost)
      .values({ workspaceId, ...values })
      .onConflictDoUpdate({ target: workspaceMattermost.workspaceId, set: values });
  });
  return getMattermostSettings(workspaceId);
}

// The links go too, even when the instance server is the same: the owner turned the
// connection off.
export async function deleteMattermostConnection(workspaceId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(mattermostChannelLink)
      .where(eq(mattermostChannelLink.workspaceId, workspaceId));
    await tx.delete(workspaceMattermost).where(eq(workspaceMattermost.workspaceId, workspaceId));
  });
}

export async function listMattermostChannels(workspaceId: number): Promise<ChannelOption[]> {
  const connection = await requireConnection(workspaceId);
  return listBotChannels(connection.server, connection.botUserId).catch(asHttpError);
}

export async function createMattermostLink(
  workspaceId: number,
  body: { projectId: number; channelId: string; events: string[] },
): Promise<MattermostLink> {
  const projects = await workspaceProjects(workspaceId);
  if (!projects.some((one) => one.id === body.projectId))
    throw new HttpError(404, 'Project not found');
  // The channel must be one the bot can post in, and its name is read from the server.
  const channel = (await listMattermostChannels(workspaceId)).find(
    (one) => one.id === body.channelId,
  );
  if (!channel) throw new HttpError(400, 'Add the bot to the channel first');
  try {
    const [row] = await db
      .insert(mattermostChannelLink)
      .values({
        workspaceId,
        projectId: body.projectId,
        channelId: channel.id,
        channelName: channel.name,
        events: body.events,
      })
      .returning({ id: mattermostChannelLink.id });
    return (await listLinks(workspaceId)).find((link) => link.id === row!.id)!;
  } catch (err) {
    if (pgErrorCode(err) === '23505')
      throw new HttpError(409, 'This project is already linked to the channel');
    throw err;
  }
}

export async function updateMattermostLink(
  workspaceId: number,
  linkId: number,
  events: string[],
): Promise<MattermostLink> {
  const updated = await db
    .update(mattermostChannelLink)
    .set({ events })
    .where(
      and(eq(mattermostChannelLink.id, linkId), eq(mattermostChannelLink.workspaceId, workspaceId)),
    )
    .returning({ id: mattermostChannelLink.id });
  if (updated.length === 0) throw new HttpError(404, 'Channel link not found');
  return (await listLinks(workspaceId)).find((link) => link.id === linkId)!;
}

export async function deleteMattermostLink(workspaceId: number, linkId: number): Promise<void> {
  const deleted = await db
    .delete(mattermostChannelLink)
    .where(
      and(eq(mattermostChannelLink.id, linkId), eq(mattermostChannelLink.workspaceId, workspaceId)),
    )
    .returning({ id: mattermostChannelLink.id });
  if (deleted.length === 0) throw new HttpError(404, 'Channel link not found');
}

// The links of the workspaces that post through the instance server, which no longer
// reaches their channels.
async function dropInstanceLinks(): Promise<void> {
  await db
    .delete(mattermostChannelLink)
    .where(
      notExists(
        db
          .select()
          .from(workspaceMattermost)
          .where(eq(workspaceMattermost.workspaceId, mattermostChannelLink.workspaceId)),
      ),
    );
}

export async function getInstanceMattermost() {
  const instance = await readInstance();
  return instance
    ? {
        serverUrl: instance.serverUrl,
        botUsername: instance.botUsername,
        matchByEmail: instance.matchByEmail,
        updatedAt: instance.updatedAt,
      }
    : null;
}

export async function setInstanceMattermost(body: {
  serverUrl: string;
  token?: string;
  matchByEmail: boolean;
}) {
  const serverUrl = parseServerUrl(body.serverUrl);
  const stored = await readInstance();
  const bot = await verifyBot(serverUrl, body.token, stored);
  if (stored && stored.serverUrl !== serverUrl) await dropInstanceLinks();
  const value: InstanceServer = {
    serverUrl,
    ...bot,
    matchByEmail: body.matchByEmail,
    updatedAt: new Date().toISOString(),
  };
  const { token: _token, ...redacted } = value;
  await writeSecret(INSTANCE_KEY, value, redacted);
  return getInstanceMattermost();
}

export async function deleteInstanceMattermost(): Promise<void> {
  await dropInstanceLinks();
  await db.delete(appSecret).where(eq(appSecret.key, INSTANCE_KEY));
}

export async function emailOf(userId: string): Promise<string | null> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  return row?.email ?? null;
}
