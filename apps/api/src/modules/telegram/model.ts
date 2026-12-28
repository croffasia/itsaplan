import { t } from 'elysia';

export const TelegramAccountResponse = t.Object({
  bot: t.String({ description: "The Telegram id of a workspace's bot, or 'instance'." }),
  botUsername: t.Nullable(t.String()),
  available: t.Boolean({
    description: "Whether one of the user's projects sends through this bot.",
  }),
  link: t.Nullable(
    t.Object({
      username: t.Nullable(t.String()),
      firstName: t.Nullable(t.String()),
      linkedAt: t.String(),
    }),
  ),
});

export const TelegramLinkStartResponse = t.Object({
  url: t.String(),
  expiresAt: t.String(),
});
