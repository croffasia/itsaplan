// HTTP tools, an edition feature (apps/api/src/modules/http-tools). A team defines a tool
// as one request to a service it stores a credential for: the agent fills the parameters,
// the api sends the request with the credential's address and key.
import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { agentTool, team } from './app';

export const httpTool = pgTable(
  'http_tool',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => team.id, { onDelete: 'cascade' }),
    // The configured tool that lists it and enables it on agents, keyed `http:<id>`.
    agentToolId: integer('agent_tool_id')
      .notNull()
      .unique()
      .references(() => agentTool.id, { onDelete: 'cascade' }),
    // The name the model calls it by. The credential it sends is the configured tool's.
    name: text('name').notNull(),
    label: text('label').notNull(),
    description: text('description').notNull(),
    method: text('method').notNull(),
    // Appended to the credential's base URL. `{param}` takes a parameter's value.
    path: text('path').notNull(),
    // What the agent fills: `{ name, in, type, required, description }` each.
    params: jsonb('params').$type<Record<string, unknown>[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('http_tool_method_check', sql`${t.method} IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')`),
    unique('http_tool_team_name_uq').on(t.teamId, t.name),
  ],
);
