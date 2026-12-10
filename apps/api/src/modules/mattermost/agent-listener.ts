import { db } from '@repo/db';
import { assertPublicHttpUrl } from '@repo/net';
import {
  awaitsProject,
  forgetOldPosts,
  handlePost,
  postMissedAnswers,
  type IncomingPost,
} from './agent-chat';
import { disableRetired, listAgentBots, markHeard, type AgentBot } from './agent-bots';
import { myChannels, postsSince, type MattermostPost } from './client';

// Listens to the agent bots over Mattermost's WebSocket API: each bot hears the posts that
// mention it and its direct messages as `posted` events. One api replica holds the sockets,
// the one that holds a Postgres advisory lock; the others try again each minute, so another
// takes over when it stops. A closed socket opens again on the next minute, and first reads
// the posts made while it was closed. Each tick also posts the answers that could not be
// posted and disables the retired bots.

const LOCK_NAMESPACE = 1_145_390_935;
const TICK_MS = 60_000;
// A post made before this, while no socket was open, is left unanswered: an answer to it
// would come too late to help.
const CATCH_UP_MS = 60 * 60_000;
// Room for a clock difference between this host and the Mattermost server; a post read
// twice is answered once.
const CLOCK_MARGIN_MS = 60_000;

interface Listening {
  socket: WebSocket;
  key: string;
}

const sockets = new Map<number, Listening>();
let lock: Awaited<ReturnType<typeof db.$client.reserve>> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

// The socket URL of the server; the server URL was checked against the SSRF guard when it was
// saved, and is again here because the socket bypasses pinnedFetch.
async function socketUrl(serverUrl: string): Promise<string> {
  const url = await assertPublicHttpUrl(`${serverUrl}/api/v4/websocket`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

interface PostedEvent {
  event?: string;
  data?: { post?: string; channel_type?: string; mentions?: string };
}

// The post this event hands the bot, when it is one for it: a direct message, a mention, or a
// reply in a thread where the bot waits for the project.
async function postFor(bot: AgentBot, raw: string): Promise<IncomingPost | null> {
  const event = JSON.parse(raw) as PostedEvent;
  if (event.event !== 'posted' || !event.data?.post) return null;
  const post = JSON.parse(event.data.post) as MattermostPost & { type?: string };
  if (post.user_id === bot.botUserId || post.type) return null;
  const direct = event.data.channel_type === 'D';
  const mentions = JSON.parse(event.data.mentions ?? '[]') as string[];
  if (direct || mentions.includes(bot.botUserId)) return { post, direct };
  if (post.root_id && (await awaitsProject(bot, post.root_id))) return { post, direct: false };
  return null;
}

function mentionsBot(bot: AgentBot, message: string): boolean {
  const name = bot.botUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\w.-])@${name}(?![\\w-])`, 'i').test(message);
}

// The posts the bot missed while its socket was closed: its direct messages, its mentions and
// the replies in threads where it waits for the project.
export async function catchUp(bot: AgentBot, openedAt: Date): Promise<void> {
  const since = Math.max(
    (bot.heardUntil?.getTime() ?? openedAt.getTime()) - CLOCK_MARGIN_MS,
    openedAt.getTime() - CATCH_UP_MS,
  );
  for (const channel of await myChannels(bot.server)) {
    for (const post of await postsSince(bot.server, channel.id, since)) {
      if (post.create_at < since || post.user_id === bot.botUserId || post.type) continue;
      const direct = channel.type === 'D';
      const forBot =
        direct ||
        mentionsBot(bot, post.message) ||
        (post.root_id !== '' && (await awaitsProject(bot, post.root_id)));
      if (forBot) await handlePost(bot, { post, direct });
    }
  }
  await markHeard(bot.id, openedAt);
}

async function listen(bot: AgentBot): Promise<void> {
  const key = `${bot.server.serverUrl}|${bot.botUserId}`;
  const open = sockets.get(bot.id);
  if (open?.key === key && open.socket.readyState <= WebSocket.OPEN) return;
  open?.socket.close();
  const socket = new WebSocket(await socketUrl(bot.server.serverUrl), {
    headers: { authorization: `Bearer ${bot.server.token}` },
  } as unknown as string[]);
  sockets.set(bot.id, { socket, key });
  socket.addEventListener('open', () => {
    void catchUp(bot, new Date()).catch((error: unknown) =>
      console.error(`[mattermost] @${bot.botUsername} could not read missed posts:`, error),
    );
  });
  socket.addEventListener('message', (message) => {
    void postFor(bot, String(message.data))
      .then((incoming) => incoming && handlePost(bot, incoming))
      .catch((error: unknown) =>
        console.error(`[mattermost] @${bot.botUsername} could not answer a post:`, error),
      );
  });
  socket.addEventListener('close', () => {
    if (sockets.get(bot.id)?.socket === socket) sockets.delete(bot.id);
  });
}

function closeAll(): void {
  for (const open of sockets.values()) open.socket.close();
  sockets.clear();
}

// Postgres frees the lock when its connection drops, so a held lock is checked to be alive
// each tick; else two replicas could listen and start every run twice.
async function holdsLock(): Promise<boolean> {
  if (lock) {
    const held = lock;
    const alive = await held`select 1`.then(
      () => true,
      () => false,
    );
    if (alive) return true;
    lock = null;
    closeAll();
    held.release();
  }
  const reserved = await db.$client.reserve();
  const [row] = await reserved`select pg_try_advisory_lock(${LOCK_NAMESPACE}, 0) as locked`;
  if (row?.locked) {
    lock = reserved;
    return true;
  }
  reserved.release();
  return false;
}

// Opens a socket for each bot and closes those of bots that are gone. A bot whose socket is
// open heard everything until now.
async function tick(): Promise<void> {
  if (!(await holdsLock())) return;
  const now = new Date();
  for (const [id, open] of sockets) {
    if (open.socket.readyState === WebSocket.OPEN) await markHeard(id, now);
  }
  await postMissedAnswers().catch((error: unknown) =>
    console.error('[mattermost] could not post missed answers:', error),
  );
  await disableRetired().catch((error: unknown) =>
    console.error('[mattermost] could not disable retired bots:', error),
  );
  await forgetOldPosts();
  const bots = await listAgentBots();
  const ids = new Set(bots.map((bot) => bot.id));
  for (const [id, open] of sockets) {
    if (!ids.has(id)) {
      open.socket.close();
      sockets.delete(id);
    }
  }
  for (const bot of bots) {
    await listen(bot).catch((error: unknown) =>
      console.error(`[mattermost] could not listen as @${bot.botUsername}:`, error),
    );
  }
}

export function startAgentListener(): void {
  if (timer) return;
  const run = () =>
    void tick().catch((error: unknown) => console.error('[mattermost] listener failed:', error));
  run();
  timer = setInterval(run, TICK_MS);
}
