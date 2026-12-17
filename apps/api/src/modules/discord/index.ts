import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { noContent } from '#shared/http';
import { errors } from '#shared/responses';
import { DiscordAccountResponse, DiscordLinkCompleteBody, DiscordLinkStartResponse } from './model';
import { completeDiscordLink, getDiscordAccount, startDiscordLink, unlinkDiscord } from './service';

// The session user's own Discord connection. Every route is self-scoped. The application
// itself is set up in god mode and per workspace.
export const discordRoutes = new Elysia({ name: 'discord', detail: { tags: ['Discord'] } })
  .use(authContext)

  .get('/discord/account', ({ user }) => getDiscordAccount(requireUser(user).id), {
    response: { 200: DiscordAccountResponse, ...errors(401) },
    detail: {
      summary: 'Get the connected Discord account',
      description:
        "The session user's Discord account, and whether one of their projects sends to Discord.",
    },
  })

  .post(
    '/discord/account/link',
    async ({ user }) => ({ url: await startDiscordLink(requireUser(user).id) }),
    {
      response: { 200: DiscordLinkStartResponse, ...errors(401, 404) },
      detail: {
        summary: 'Start connecting a Discord account',
        description: 'Returns the Discord authorization address that completes the connection.',
      },
    },
  )

  .delete(
    '/discord/account',
    async ({ user }) => {
      await unlinkDiscord(requireUser(user).id);
      return noContent();
    },
    {
      response: { 204: t.Void(), ...errors(401) },
      detail: { summary: 'Disconnect the Discord account' },
    },
  )

  .post(
    '/discord/account/complete',
    async ({ user, body }) => {
      await completeDiscordLink(requireUser(user).id, body.code, body.state);
      return noContent();
    },
    {
      body: DiscordLinkCompleteBody,
      response: { 204: t.Void(), ...errors(400, 401, 404, 409) },
      detail: {
        summary: 'Complete connecting a Discord account',
        description: 'Takes the code and state Discord sent back to the redirect URL.',
      },
    },
  );
