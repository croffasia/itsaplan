// The audit log, an edition feature (apps/api/src/modules/audit-log). One row per admin or
// security action and per sign-in. Rows keep the names they had when written, so an entry
// still reads right after the account, workspace or project is renamed or deleted.
import { index, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import { workspace } from './app';

export const auditEvent = pgTable(
  'audit_event',
  {
    id: serial('id').primaryKey(),
    // Null for an instance event: god mode settings, users, sign-ins outside any workspace.
    workspaceId: integer('workspace_id').references(() => workspace.id, { onDelete: 'cascade' }),
    // No foreign key: the entry outlives the account.
    actorUserId: text('actor_user_id'),
    actorName: text('actor_name'),
    actorEmail: text('actor_email'),
    // Such as `project.member.role_changed`; see apps/api/src/modules/audit-log/events.ts.
    action: text('action').notNull(),
    // What it acted on, as a reader names it: "HUB", "Hub team", "ann@example.com".
    target: text('target'),
    // The project or team the target is in, for a reader of the workspace's log.
    place: text('place'),
    // The changed field names and the ids involved; never secrets or full bodies.
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_event_workspace_idx').on(t.workspaceId, t.createdAt),
    index('audit_event_created_idx').on(t.createdAt),
  ],
);
