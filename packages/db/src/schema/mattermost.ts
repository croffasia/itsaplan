// A workspace's Mattermost server, an edition feature (apps/api/src/modules/mattermost):
// a bot posts the events of linked projects to channels.
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { project, workspace } from './app';

// The bot's access token is stored encrypted with APP_ENCRYPTION_KEY.
export const workspaceMattermost = pgTable('workspace_mattermost', {
  workspaceId: integer('workspace_id')
    .primaryKey()
    .references(() => workspace.id, { onDelete: 'cascade' }),
  serverUrl: text('server_url').notNull(),
  botUserId: text('bot_user_id').notNull(),
  botUsername: text('bot_username').notNull(),
  ciphertext: text('ciphertext').notNull(),
  iv: text('iv').notNull(),
  authTag: text('auth_tag').notNull(),
  // A Mattermost account with the same email address as a member is mentioned for them.
  // Off by default: on a server that does not verify addresses, anyone could claim one.
  matchByEmail: boolean('match_by_email').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mattermostChannelLink = pgTable(
  'mattermost_channel_link',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    channelId: text('channel_id').notNull(),
    // "Team / Channel" when the link was made, for display.
    channelName: text('channel_name').notNull(),
    // The webhook event types (modules/webhooks/service.ts) the channel is sent.
    events: jsonb('events').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('mattermost_channel_link_project_channel').on(t.projectId, t.channelId),
    index('mattermost_channel_link_workspace_idx').on(t.workspaceId),
  ],
);
