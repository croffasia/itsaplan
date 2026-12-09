import { t } from 'elysia';

export const auditListQuery = t.Object({
  search: t.Optional(t.String({ maxLength: 200 })),
  from: t.Optional(t.String({ format: 'date-time', description: 'Inclusive.' })),
  to: t.Optional(t.String({ format: 'date-time', description: 'Exclusive.' })),
  before: t.Optional(t.Numeric({ minimum: 1, description: 'nextCursor of the previous page.' })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 200, description: 'Default 50.' })),
  // God's view: every workspace's events with the instance's. Off reads only the instance's.
  all: t.Optional(t.BooleanString()),
});

export const AuditEventResponse = t.Object({
  id: t.Number(),
  workspaceId: t.Nullable(t.Number()),
  actorUserId: t.Nullable(t.String()),
  actorName: t.Nullable(t.String()),
  actorEmail: t.Nullable(t.String()),
  action: t.String(),
  target: t.Nullable(t.String()),
  place: t.Nullable(t.String()),
  details: t.Record(t.String(), t.Any()),
  ip: t.Nullable(t.String()),
  userAgent: t.Nullable(t.String()),
  createdAt: t.String(),
});

export const AuditPageResponse = t.Object({
  items: t.Array(AuditEventResponse),
  nextCursor: t.Nullable(t.Number()),
});

export const AuditSettingsBody = t.Object({
  retentionDays: t.Integer({ minimum: 1, maximum: 3650 }),
});
