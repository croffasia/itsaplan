import { t } from 'elysia';

const baseEventFields = {
  assigned: t.Boolean(),
  mentioned: t.Boolean(),
  commented: t.Boolean(),
  state_changed: t.Boolean(),
};

// The events an extension adds (`setRequestEvents`) come as further keys.
const extraEvents = { additionalProperties: t.Boolean() };

const EventToggles = t.Object(
  {
    ...baseEventFields,
    reacted: t.Boolean(),
    request_received: t.Boolean(),
    request_assigned: t.Boolean(),
    request_decided: t.Boolean(),
  },
  extraEvents,
);

// An event left out keeps its value, so a client that predates it still saves the others.
const EventTogglesBody = t.Object(
  {
    ...baseEventFields,
    reacted: t.Optional(t.Boolean()),
    request_received: t.Optional(t.Boolean()),
    request_assigned: t.Optional(t.Boolean()),
    request_decided: t.Optional(t.Boolean()),
  },
  extraEvents,
);

export const NotificationPreferences = t.Object({
  emailEvents: EventToggles,
  telegramEvents: EventToggles,
  slackEvents: EventToggles,
  discordEvents: EventToggles,
  pushEvents: EventToggles,
});

// A PUT without slackEvents, discordEvents or pushEvents keeps what the project sends there
// now, so a client that predates a channel does not turn it off.
export const ProjectNotificationPreferenceBody = t.Object({
  emailEvents: EventTogglesBody,
  telegramEvents: EventTogglesBody,
  slackEvents: t.Optional(EventTogglesBody),
  discordEvents: t.Optional(EventTogglesBody),
  pushEvents: t.Optional(EventTogglesBody),
});

export const AccountNotificationPreferencesResponse = t.Object({
  defaults: NotificationPreferences,
  defaultsEmail: t.Boolean({
    description:
      'Whether the defaults send email: a team with at least one project, that the user is in or their workspace role reaches, has a mail provider turned on for it. A request of no project goes out by the defaults.',
  }),
  projects: t.Array(
    t.Object({
      id: t.Number(),
      name: t.String(),
      team: t.Object({ id: t.Number(), name: t.String() }),
      telegramBot: t.Nullable(
        t.String({
          description:
            'The bot of /telegram/accounts to link for its messages, null while Telegram is off.',
        }),
      ),
      slackTeamId: t.Nullable(
        t.String({
          description: 'The Slack workspace its messages go to, null while Slack is off.',
        }),
      ),
      discord: t.Boolean({ description: 'Whether it sends to Discord.' }),
      email: t.Boolean({
        description:
          'Whether it sends email: its team, its workspace or the instance has a mail provider turned on for it.',
      }),
      preferences: t.Nullable(NotificationPreferences, {
        description: 'Null while the project follows the defaults.',
      }),
    }),
  ),
});

const NotificationPreferencesBody = t.Object({
  emailEvents: EventTogglesBody,
  telegramEvents: EventTogglesBody,
  slackEvents: EventTogglesBody,
  discordEvents: EventTogglesBody,
  pushEvents: EventTogglesBody,
});

export const AccountNotificationPreferencesPatch = t.Object({
  defaults: t.Optional(NotificationPreferencesBody),
  resetProjects: t.Optional(
    t.Boolean({
      description:
        'True returns every project to the defaults, archived ones and those the user left included. Applied before projects.',
    }),
  ),
  projects: t.Optional(
    t.Array(
      t.Object({
        projectId: t.Integer(),
        preferences: t.Nullable(NotificationPreferencesBody, {
          description: 'Null returns the project to the defaults.',
        }),
      }),
    ),
  ),
});
