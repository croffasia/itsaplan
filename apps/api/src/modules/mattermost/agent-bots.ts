import { aiAgent, db, mattermostAgentBot, team, user } from '@repo/db';
import { decryptSecret, encryptSecret } from '@repo/crypto';
import { getObject } from '@repo/storage';
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { onAgentChange, type AgentChange } from '#modules/agents/core/lifecycle';
import {
  addTeamMember,
  createBot,
  createUserToken,
  disableBot,
  enableBot,
  listTeams,
  MattermostError,
  patchBot,
  setProfileImage,
  userByUsername,
  type MattermostServer,
} from './client';
import { connectionOf, type MattermostConnection } from './service';

// Each internal agent of a workspace with a Mattermost server has a bot account there, named
// after the agent, so people mention it as `@username` and send it direct messages. The bot
// joins every team the workspace's own bot is in. A bot whose agent is deleted, or whose
// workspace left its server, is retired: disabled there, retried each listener tick until
// the server agrees.
// The bots are made and changed with the workspace's admin token: Mattermost lets no bot
// make or change another, so a workspace with no admin token gets no agent bots.

export interface AgentBot {
  id: number;
  workspaceId: number;
  agentId: number;
  botUserId: string;
  botUsername: string;
  server: MattermostServer;
  heardUntil: Date | null;
}

const botFields = {
  id: mattermostAgentBot.id,
  workspaceId: mattermostAgentBot.workspaceId,
  agentId: mattermostAgentBot.agentId,
  serverUrl: mattermostAgentBot.serverUrl,
  botUserId: mattermostAgentBot.botUserId,
  botUsername: mattermostAgentBot.botUsername,
  ciphertext: mattermostAgentBot.ciphertext,
  iv: mattermostAgentBot.iv,
  authTag: mattermostAgentBot.authTag,
  heardUntil: mattermostAgentBot.heardUntil,
};

const active = isNull(mattermostAgentBot.retiredAt);

// Only a retired bot has lost its agent, and none of those is read here.
function toBot(row: typeof mattermostAgentBot.$inferSelect | BotRow): AgentBot {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    agentId: row.agentId!,
    botUserId: row.botUserId,
    botUsername: row.botUsername,
    server: { serverUrl: row.serverUrl, token: decryptSecret(row) },
    heardUntil: row.heardUntil,
  };
}

type BotRow = { [K in keyof typeof botFields]: (typeof mattermostAgentBot.$inferSelect)[K] };

export async function listAgentBots(workspaceId?: number): Promise<AgentBot[]> {
  const rows = await db
    .select(botFields)
    .from(mattermostAgentBot)
    .where(
      and(
        active,
        workspaceId === undefined ? undefined : eq(mattermostAgentBot.workspaceId, workspaceId),
      ),
    );
  return rows.map(toBot);
}

interface AgentRow {
  id: number;
  username: string;
  name: string;
  image: string | null;
  workspaceId: number;
}

function agentsWhere(where: ReturnType<typeof eq>) {
  return db
    .select({
      id: aiAgent.id,
      username: aiAgent.username,
      name: user.name,
      image: user.image,
      workspaceId: team.workspaceId,
    })
    .from(aiAgent)
    .innerJoin(user, eq(user.id, aiAgent.userId))
    .innerJoin(team, eq(team.id, aiAgent.teamId))
    .where(and(where, eq(aiAgent.kind, 'internal')));
}

const AVATAR = /^\/avatars\/([^/]+)\/raw$/;
const AVATAR_BYTES = 2_000_000;

// The agent's own avatar, when it has one in the object store.
async function avatarOf(image: string | null): Promise<{ type: string; data: Buffer } | null> {
  const id = image?.match(AVATAR)?.[1];
  if (!id) return null;
  try {
    const object = await getObject(`avatars/${id}`);
    const data = Buffer.from(await new Response(object.body).arrayBuffer());
    return data.length <= AVATAR_BYTES ? { type: object.contentType, data } : null;
  } catch {
    return null;
  }
}

// A username another account holds already gets a suffix.
async function freeUsername(server: MattermostServer, wanted: string): Promise<string> {
  const base = wanted
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .slice(0, 50);
  for (const candidate of [base, `${base}-agent`, `${base}-${crypto.randomUUID().slice(0, 4)}`]) {
    if (!(await userByUsername(server, candidate))) return candidate;
  }
  throw new MattermostError(409, `No free username for ${wanted}`);
}

async function joinTeams(
  connection: MattermostConnection,
  admin: MattermostServer,
  botUserId: string,
): Promise<void> {
  for (const team of await listTeams(connection.server, connection.botUserId)) {
    await addTeamMember(admin, team.id, botUserId).catch(() => undefined);
  }
}

async function createAgentBot(
  connection: MattermostConnection,
  server: MattermostServer,
  agent: AgentRow,
): Promise<AgentBot> {
  const username = await freeUsername(server, agent.username);
  const bot = await createBot(server, {
    username,
    displayName: agent.name,
    description: 'An AI agent of the project tracker. Mention it or send it a message.',
  });
  const { token } = await createUserToken(server, bot.user_id, 'Project tracker agent');
  const avatar = await avatarOf(agent.image);
  if (avatar) await setProfileImage(server, bot.user_id, avatar).catch(() => undefined);
  await joinTeams(connection, server, bot.user_id);
  const [row] = await db
    .insert(mattermostAgentBot)
    .values({
      workspaceId: agent.workspaceId,
      agentId: agent.id,
      serverUrl: server.serverUrl,
      botUserId: bot.user_id,
      botUsername: bot.username,
      ...encryptSecret(token),
    })
    .onConflictDoUpdate({
      target: [mattermostAgentBot.workspaceId, mattermostAgentBot.agentId],
      targetWhere: active,
      set: {
        serverUrl: server.serverUrl,
        botUserId: bot.user_id,
        botUsername: bot.username,
        ...encryptSecret(token),
      },
    })
    .returning();
  return toBot(row!);
}

// Brings the agent's bot in line with the agent: made when it has none on the workspace's
// server, renamed to the agent's name and username otherwise.
async function syncAgent(agent: AgentRow): Promise<void> {
  const connection = await connectionOf(agent.workspaceId);
  const admin = connection?.admin;
  if (!connection || !admin) return;
  const [row] = await db
    .select(botFields)
    .from(mattermostAgentBot)
    .where(
      and(
        eq(mattermostAgentBot.workspaceId, agent.workspaceId),
        eq(mattermostAgentBot.agentId, agent.id),
        active,
      ),
    );
  if (!row || row.serverUrl !== connection.server.serverUrl) {
    await createAgentBot(connection, admin, agent);
    return;
  }
  const username =
    row.botUsername === agent.username.toLowerCase()
      ? row.botUsername
      : await freeUsername(admin, agent.username).catch(() => row.botUsername);
  await enableBot(admin, row.botUserId).catch(() => undefined);
  const bot = await patchBot(admin, row.botUserId, {
    username,
    displayName: agent.name,
  });
  if (bot.username !== row.botUsername) {
    await db
      .update(mattermostAgentBot)
      .set({ botUsername: bot.username })
      .where(eq(mattermostAgentBot.id, row.id));
  }
}

// Every agent of the workspace, for a server that was just connected. Returns the agents
// whose bot could not be made, with what the server said.
export async function syncWorkspaceAgents(
  workspaceId: number,
): Promise<{ agent: string; error: string }[]> {
  const failed: { agent: string; error: string }[] = [];
  for (const agent of await agentsWhere(eq(team.workspaceId, workspaceId))) {
    try {
      await syncAgent(agent);
    } catch (error) {
      failed.push({ agent: agent.username, error: errorText(error) });
    }
  }
  return failed;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The bots of a workspace that left a server, or whose server was turned off.
export async function dropWorkspaceBots(workspaceId: number, keepServerUrl?: string) {
  await retire(
    and(
      eq(mattermostAgentBot.workspaceId, workspaceId),
      keepServerUrl ? ne(mattermostAgentBot.serverUrl, keepServerUrl) : undefined,
    ),
  );
}

async function retire(where: ReturnType<typeof and>): Promise<void> {
  await db.update(mattermostAgentBot).set({ retiredAt: new Date() }).where(and(where, active));
  await disableRetired();
}

// Disables the retired bots and forgets each one the server disabled or no longer has. A bot
// on a server the workspace no longer reaches with an admin token cannot be disabled from
// here, so it is forgotten too.
export async function disableRetired(): Promise<void> {
  const rows = await db
    .select(botFields)
    .from(mattermostAgentBot)
    .where(isNotNull(mattermostAgentBot.retiredAt));
  const connections = new Map<number, MattermostConnection | null>();
  for (const row of rows) {
    if (!connections.has(row.workspaceId))
      connections.set(row.workspaceId, await connectionOf(row.workspaceId));
    const admin = connections.get(row.workspaceId)?.admin;
    if (admin?.serverUrl === row.serverUrl) {
      const done = await disableBot(admin, row.botUserId).then(
        () => true,
        (error: unknown) => error instanceof MattermostError && error.status === 404,
      );
      if (!done) continue;
    }
    await db.delete(mattermostAgentBot).where(eq(mattermostAgentBot.id, row.id));
  }
}

async function onChange(change: AgentChange): Promise<void> {
  if (change.type === 'deleting') {
    await retire(eq(mattermostAgentBot.agentId, change.agentId));
    return;
  }
  const [agent] = await agentsWhere(eq(aiAgent.id, change.agentId));
  if (agent) await syncAgent(agent);
}

let installed: (() => void) | null = null;

export function installAgentBots(): void {
  installed ??= onAgentChange(onChange);
}

export function removeAgentBots(): void {
  installed?.();
  installed = null;
}

// The workspace's internal agents with the username of their bot, null for one with none.
export async function agentBotList(workspaceId: number) {
  const [agents, bots] = await Promise.all([
    agentsWhere(eq(team.workspaceId, workspaceId)),
    listAgentBots(workspaceId),
  ]);
  const byAgent = new Map(bots.map((bot) => [bot.agentId, bot.botUsername]));
  return agents
    .map((agent) => ({
      agentId: agent.id,
      agentName: agent.name,
      botUsername: byAgent.get(agent.id) ?? null,
    }))
    .sort((a, b) => a.agentName.localeCompare(b.agentName));
}

export async function agentBotById(id: number): Promise<AgentBot | null> {
  const [row] = await db
    .select(botFields)
    .from(mattermostAgentBot)
    .where(and(eq(mattermostAgentBot.id, id), active));
  return row ? toBot(row) : null;
}

export async function markHeard(botId: number, until: Date): Promise<void> {
  await db
    .update(mattermostAgentBot)
    .set({ heardUntil: until })
    .where(eq(mattermostAgentBot.id, botId));
}
