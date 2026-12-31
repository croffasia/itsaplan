import { t } from 'elysia';
import { SMTP_TIMEOUT_MAX_SECONDS } from '@repo/mailer';
import { ENCRYPTION_MODES } from './service';

const encryption = t.UnionEnum([...ENCRYPTION_MODES]);

// The redacted settings DTO (NotificationSettingsDto from the service). Secrets are never
// returned; each is replaced by a boolean telling whether a value is stored.
const settingsFields = {
  // Deliver email through the instance provider.
  system: t.Object({ enabled: t.Boolean() }),
  // Whether that instance provider exists and is shared with teams right now. Nobody
  // below the administrator can see or change it, so the UI states why sending is off.
  systemAvailable: t.Boolean(),
  smtp: t.Object({
    enabled: t.Boolean(),
    host: t.String(),
    port: t.Nullable(t.Number()),
    encryption,
    username: t.String(),
    hasPassword: t.Boolean(),
    timeout: t.Nullable(t.Number()),
  }),
  resend: t.Object({ enabled: t.Boolean(), hasApiKey: t.Boolean() }),
  from: t.String(),
  telegram: t.Object({
    enabled: t.Boolean(),
    own: t.Boolean({ description: "Whether the bot of its own token sends, not the instance's." }),
    hasBotToken: t.Boolean(),
    botUsername: t.String(),
  }),
};

export const TeamNotificationSettingsResponse = t.Object(settingsFields);

export const WorkspaceNotificationSettingsResponse = t.Object({
  ...settingsFields,
  instanceBotUsername: t.Nullable(
    t.String({ description: 'The instance Telegram bot, null while there is none.' }),
  ),
  saved: t.Boolean({
    description: "Whether the workspace saved settings. Until then a team's can be moved here.",
  }),
  teams: t.Array(t.Object({ id: t.Number(), name: t.String(), ref: t.String() }), {
    description: 'The teams that still send through settings of their own.',
  }),
});

// Every section optional so each provider card can save on its own. Secret fields
// are optional and, when omitted or empty, keep their stored value.
export const NotificationSettingsBody = t.Object({
  system: t.Optional(t.Object({ enabled: t.Boolean() })),
  smtp: t.Optional(
    t.Object({
      enabled: t.Boolean(),
      host: t.String(),
      port: t.Nullable(t.Integer({ minimum: 1, maximum: 65535 })),
      encryption,
      username: t.String(),
      password: t.Optional(t.String()),
      timeout: t.Nullable(t.Integer({ minimum: 1, maximum: SMTP_TIMEOUT_MAX_SECONDS })),
    }),
  ),
  resend: t.Optional(t.Object({ enabled: t.Boolean(), apiKey: t.Optional(t.String()) })),
  from: t.Optional(t.String({ maxLength: 320 })),
  telegram: t.Optional(
    t.Object({
      enabled: t.Boolean(),
      own: t.Optional(t.Boolean()),
      botToken: t.Optional(t.String()),
    }),
  ),
});

export const MoveTeamSettingsBody = t.Object({ teamId: t.Integer() });
