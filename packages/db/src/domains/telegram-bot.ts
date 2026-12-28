import { readSecret } from '../secrets';

// The instance Telegram bot, stored encrypted in app_secret under 'telegram.bot'.
// Three processes read it: the api (settings UI, account linking), the bot (long
// polling), and the worker (delivery for a workspace with no bot of its own). The api
// owns the write, so a field added here has to be set there too.

export const TELEGRAM_BOT_SECRET_KEY = 'telegram.bot';

// The instance bot in user_telegram_account.bot.
export const INSTANCE_BOT = 'instance';

export interface InstanceBotConfig {
  enabled: boolean;
  botToken: string; // secret
  // Resolved from getMe when the token is saved, so the deep link can be built
  // without asking the administrator to type the name a second time.
  botUsername: string;
}

export async function getInstanceBotConfig(): Promise<InstanceBotConfig> {
  const stored = await readSecret<InstanceBotConfig>(TELEGRAM_BOT_SECRET_KEY);
  // Merge over the default so a config written before a field was added stays valid.
  return { enabled: false, botToken: '', botUsername: '', ...stored };
}

// Whether the instance bot can be used right now. People can connect to it only when
// this is true, and Telegram delivery goes through it only when it is.
export function isInstanceBotUsable(config: InstanceBotConfig): boolean {
  return config.enabled && config.botToken.length > 0;
}

// The Telegram id of a bot, which its token starts with. A new token of the same bot
// keeps it.
export function telegramBotId(botToken: string): string {
  return botToken.split(':', 1)[0]!;
}
