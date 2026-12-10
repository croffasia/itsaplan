import { t } from 'elysia';
import type { WebhookEventType } from '#modules/webhooks/service';

// The webhook events, without comment.deleted: a deleted comment has nothing left to post.
export const MattermostEvent = t.UnionEnum([
  'issue.created',
  'issue.updated',
  'issue.deleted',
  'issue.assigned',
  'issue.state_changed',
  'issue.label_changed',
  'issue.link_changed',
  'comment.created',
  'comment.updated',
  'agent_run.finished',
] as const satisfies readonly WebhookEventType[]);

export const mattermostLinkParams = t.Object({
  workspaceId: t.Numeric(),
  linkId: t.Numeric(),
});

export const MattermostConnectionBody = t.Object({
  serverUrl: t.String({
    minLength: 1,
    maxLength: 500,
    description: 'Such as https://chat.example.com',
  }),
  token: t.Optional(
    t.String({
      minLength: 1,
      maxLength: 200,
      description: "The bot's access token. Required when none is stored or the server changes.",
    }),
  ),
  matchByEmail: t.Boolean({
    description:
      'Mention a member by the Mattermost account with the same email address. Turn on only ' +
      'for a server that verifies its users’ addresses.',
  }),
});

export const WorkspaceMattermostBody = t.Object({
  ...MattermostConnectionBody.properties,
  adminToken: t.Optional(
    t.Nullable(
      t.String({
        minLength: 1,
        maxLength: 200,
        description:
          "A system admin's access token, used only to make the agents' bot accounts. Left out " +
          'keeps the stored one while the server stays the same; null removes it.',
      }),
    ),
  ),
});

export const MattermostLinkBody = t.Object({
  projectId: t.Integer({ minimum: 1 }),
  channelId: t.String({ minLength: 1, maxLength: 64 }),
  events: t.Array(MattermostEvent, { minItems: 1, uniqueItems: true }),
});

export const MattermostLinkPatch = t.Object({
  events: t.Array(MattermostEvent, { minItems: 1, uniqueItems: true }),
});

export const MattermostLinkResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  projectName: t.String(),
  channelId: t.String(),
  channelName: t.String(),
  events: t.Array(t.String()),
  createdAt: t.String(),
});

export const MattermostSettingsResponse = t.Object({
  connection: t.Nullable(
    t.Object({
      serverUrl: t.String(),
      botUsername: t.String(),
      matchByEmail: t.Boolean(),
      adminUsername: t.Nullable(t.String()),
      updatedAt: t.String(),
    }),
  ),
  instance: t.Nullable(t.Object({ serverUrl: t.String(), botUsername: t.String() }), {
    description: 'The server god mode sets, used while the workspace has none of its own.',
  }),
  links: t.Array(MattermostLinkResponse),
  projects: t.Array(t.Object({ id: t.Number(), name: t.String(), teamName: t.String() })),
});

export const MattermostChannelResponse = t.Object({ id: t.String(), name: t.String() });

export const InstanceMattermostResponse = t.Nullable(
  t.Object({
    serverUrl: t.String(),
    botUsername: t.String(),
    matchByEmail: t.Boolean(),
    updatedAt: t.String(),
  }),
);

export const MattermostAgentBotsResponse = t.Object({
  bots: t.Array(
    t.Object({ agentId: t.Number(), agentName: t.String(), botUsername: t.Nullable(t.String()) }),
  ),
  failed: t.Array(t.Object({ agent: t.String(), error: t.String() })),
});
