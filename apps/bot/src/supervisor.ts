import type { Bot } from 'grammy';
import { getJobSettings, listTelegramBots, telegramBotId } from '@repo/db';
import { createBot } from './bot';

// Keeps the running bots in step with the stored settings: the instance's bot and the own
// bots of workspaces. The tokens are not env configuration: an administrator or a workspace
// owner sets them in the interface, so this polls the database and starts, stops, or
// replaces a bot when they change. Without that, adding a token would need a redeploy.
//
// Long polling means exactly one process may hold a token — Telegram hands each
// update to a single getUpdates caller. That is why this service runs as one
// instance and must not be scaled to several replicas.

// How soon to try again after the database could not be read. Shorter than the steady
// interval, which is itself stored in the database: at startup Postgres is often still
// accepting its first connections.
const RETRY_INTERVAL_MS = 5000;

interface RunningBot {
  bot: Bot;
  bots: string[];
}

// By token.
const running = new Map<string, RunningBot>();
let stopped = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export interface SupervisorHandle {
  stop: () => Promise<void>;
}

export function startSupervisor(): SupervisorHandle {
  stopped = false;
  void loop();
  return { stop };
}

async function stop(): Promise<void> {
  stopped = true;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  await Promise.all([...running.keys()].map(stopBot));
}

async function stopBot(token: string): Promise<void> {
  const entry = running.get(token);
  running.delete(token);
  try {
    await entry?.bot.stop();
  } catch (err) {
    // Stopping confirms the last update with Telegram, which refuses a revoked token. The
    // other bots must not wait for it.
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[bot] stopping bot ${telegramBotId(token)}: ${reason}`);
  }
}

async function loop(): Promise<void> {
  if (stopped) return;
  let delay: number;
  try {
    delay = (await getJobSettings()).bot.configPollIntervalMs;
    await reconcile();
  } catch (err) {
    // The database being briefly unreachable must not kill the service, and the
    // bots already running keep running meanwhile.
    delay = RETRY_INTERVAL_MS;
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[bot] could not read bot settings: ${reason}`);
  }
  if (stopped) return;
  timer = setTimeout(loop, delay);
}

async function reconcile(): Promise<void> {
  const wanted = await listTelegramBots();
  await Promise.all([...running.keys()].filter((token) => !wanted.has(token)).map(stopBot));
  for (const [token, bots] of wanted) {
    const entry = running.get(token);
    if (entry) entry.bots = bots;
    else startBot(token, bots);
  }
}

function startBot(token: string, bots: string[]): void {
  const entry: RunningBot = { bot: createBot(token, () => entry.bots), bots };
  running.set(token, entry);
  // bot.start() resolves only when the bot stops, so it is not awaited here. It
  // rejects when the token is rejected by Telegram, which bot.catch does not cover:
  // drop the entry so the next poll tries again instead of assuming it is running.
  entry.bot
    .start({
      onStart: (me) => console.log(`[bot] polling as @${me.username}`),
      // Only what this bot acts on, so Telegram does not queue updates it ignores.
      allowed_updates: ['message'],
    })
    .catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : String(err);
      console.error(`[bot] polling of bot ${telegramBotId(token)} stopped: ${reason}`);
      if (running.get(token) === entry) running.delete(token);
    });
}
