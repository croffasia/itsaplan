// A workspace's Mattermost server, an edition feature (apps/api/src/modules/mattermost):
// a bot posts the events of linked projects to channels.
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { agentRun, aiAgent, project, workspace } from './app';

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
  // A person's access token, used only to make and change the agents' bot accounts:
  // Mattermost lets no bot make another. Null while the workspace has none.
  adminUsername: text('admin_username'),
  adminCiphertext: text('admin_ciphertext'),
  adminIv: text('admin_iv'),
  adminAuthTag: text('admin_auth_tag'),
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

// The Mattermost bot account of an agent on a workspace's server, so people mention it as
// `@username` and send it direct messages. Its access token is stored encrypted. A retired
// bot, whose agent was deleted or whose server was left, stays until it is disabled there.
export const mattermostAgentBot = pgTable(
  'mattermost_agent_bot',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    agentId: integer('agent_id').references(() => aiAgent.id, { onDelete: 'set null' }),
    // The server the bot is on: a workspace that changes server gets new bots.
    serverUrl: text('server_url').notNull(),
    botUserId: text('bot_user_id').notNull(),
    botUsername: text('bot_username').notNull(),
    ciphertext: text('ciphertext').notNull(),
    iv: text('iv').notNull(),
    authTag: text('auth_tag').notNull(),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    // Posts before this time were heard; a socket that opens again reads the ones after it.
    heardUntil: timestamp('heard_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mattermost_agent_bot_workspace_agent')
      .on(t.workspaceId, t.agentId)
      .where(sql`${t.retiredAt} IS NULL`),
  ],
);

// A run a Mattermost post started, and the post that waits for its answer.
export const mattermostAgentRun = pgTable('mattermost_agent_run', {
  runId: integer('run_id')
    .primaryKey()
    .references(() => agentRun.id, { onDelete: 'cascade' }),
  botId: integer('bot_id')
    .notNull()
    .references(() => mattermostAgentBot.id, { onDelete: 'cascade' }),
  channelId: text('channel_id').notNull(),
  // The thread the answer goes to, and the "Working on it" post it replaces.
  rootPostId: text('root_post_id').notNull(),
  replyPostId: text('reply_post_id').notNull(),
  // Set once the answer replaced the post; a finished run without it is posted again.
  answeredAt: timestamp('answered_at', { withTimezone: true }),
});

// The posts a bot took on, so one heard both live and when the socket catches up is
// answered once.
export const mattermostAgentPost = pgTable(
  'mattermost_agent_post',
  {
    botId: integer('bot_id')
      .notNull()
      .references(() => mattermostAgentBot.id, { onDelete: 'cascade' }),
    postId: text('post_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.botId, t.postId] })],
);

// The project a Mattermost thread works in, picked once per agent and thread. A row with no
// project is a thread where the bot asked which one, so a reply there without a mention is
// read as the answer.
export const mattermostThreadProject = pgTable(
  'mattermost_thread_project',
  {
    botId: integer('bot_id')
      .notNull()
      .references(() => mattermostAgentBot.id, { onDelete: 'cascade' }),
    rootPostId: text('root_post_id').notNull(),
    projectId: integer('project_id').references(() => project.id, { onDelete: 'cascade' }),
  },
  (t) => [unique('mattermost_thread_project_bot_root').on(t.botId, t.rootPostId)],
);
