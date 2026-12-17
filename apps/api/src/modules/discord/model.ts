import { t } from 'elysia';

const discordAppFields = {
  hasBotToken: t.Boolean(),
  hasClientSecret: t.Boolean(),
  // Resolved from the bot token when it is saved, so the administrator can confirm it.
  applicationName: t.String(),
  // The address to list among the application's OAuth2 redirects.
  redirectUrl: t.String(),
};

const discordAppPatchFields = {
  botToken: t.Optional(t.String({ maxLength: 200 })),
  clientSecret: t.Optional(t.String({ maxLength: 200 })),
};

export const InstanceDiscordSettingsResponse = t.Object({
  enabled: t.Boolean(),
  ...discordAppFields,
});

export const InstanceDiscordSettingsBody = t.Object({
  enabled: t.Optional(t.Boolean()),
  ...discordAppPatchFields,
});

export const WorkspaceDiscordSettingsResponse = t.Object({
  enabled: t.Boolean(),
  own: t.Boolean(),
  ...discordAppFields,
  instanceApplicationName: t.Nullable(t.String()),
});

export const WorkspaceDiscordSettingsBody = t.Object({
  enabled: t.Boolean(),
  own: t.Boolean(),
  ...discordAppPatchFields,
});

export const DiscordAccountResponse = t.Object({
  available: t.Boolean({
    description: "Whether one of the user's projects sends to Discord, so it can be connected.",
  }),
  link: t.Nullable(
    t.Object({ username: t.String(), name: t.Nullable(t.String()), linkedAt: t.String() }),
  ),
});

export const DiscordLinkStartResponse = t.Object({ url: t.String() });

export const DiscordLinkCompleteBody = t.Object({
  code: t.String({ minLength: 1, maxLength: 512 }),
  state: t.String({ minLength: 1, maxLength: 64 }),
});
