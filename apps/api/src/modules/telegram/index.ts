import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { errors } from '#shared/responses';
import { noContent } from '#shared/http';
import { TelegramAccountResponse, TelegramLinkStartResponse } from './model';
import { getTelegramAccounts, startTelegramLink, unlinkTelegram } from './service';

// The session user's own Telegram connections, one per bot their projects send through.
// Every route is self-scoped. Connecting mints a one-time code and returns the deep link
// that opens the bot with it; the bot service completes the link when the user presses
// start. The bots are set up in god mode and per workspace.
export const telegramRoutes = new Elysia({ name: 'telegram', detail: { tags: ['Telegram'] } })
  .use(authContext)

  .get('/telegram/accounts', ({ user }) => getTelegramAccounts(requireUser(user).id), {
    response: { 200: t.Array(TelegramAccountResponse), ...errors(401) },
    detail: {
      summary: 'List connected Telegram accounts',
      description:
        "The Telegram bots the session user's projects send through and those the user is connected to, with their account in each.",
    },
  })

  .post(
    '/telegram/accounts/:bot/link',
    ({ params, user }) => startTelegramLink(requireUser(user).id, params.bot),
    {
      response: { 200: TelegramLinkStartResponse, ...errors(401, 404) },
      detail: {
        summary: 'Start connecting a Telegram account',
        description: 'Returns the address that opens the bot and completes the connection.',
      },
    },
  )

  .delete(
    '/telegram/accounts/:bot',
    async ({ params, user }) => {
      await unlinkTelegram(requireUser(user).id, params.bot);
      return noContent();
    },
    {
      response: { 204: t.Void(), ...errors(401) },
      detail: { summary: 'Disconnect a Telegram account' },
    },
  );
