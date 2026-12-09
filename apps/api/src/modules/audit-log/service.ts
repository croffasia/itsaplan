import {
  auditEvent,
  db,
  getSetting,
  project,
  projectAction,
  setSetting,
  team,
  teamMember,
  user,
  webhook,
  workspace,
  workspaceManager,
} from '@repo/db';
import { and, desc, eq, ilike, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { iso } from '#shared/lib';
import { getProjectByRef } from '#modules/projects/service';
import type { AuditScope } from './events';

const SETTINGS_KEY = 'audit-log';
export const DEFAULT_RETENTION_DAYS = 30;

export interface AuditSettings {
  retentionDays: number;
}

export async function getAuditSettings(): Promise<AuditSettings> {
  const stored = await getSetting<AuditSettings>(SETTINGS_KEY);
  return { retentionDays: stored?.retentionDays ?? DEFAULT_RETENTION_DAYS };
}

export async function setAuditSettings(settings: AuditSettings): Promise<AuditSettings> {
  await setSetting(SETTINGS_KEY, settings);
  return settings;
}

export interface AuditPlace {
  workspaceId: number | null;
  target: string | null;
  place: string | null;
}

// Where an action happened, read before the handler runs, so a delete still finds what it
// deletes. `userId` resolves a project key the way the route does.
export async function resolvePlace(
  scope: AuditScope,
  params: Record<string, unknown>,
  userId: string | null,
): Promise<AuditPlace> {
  const none: AuditPlace = { workspaceId: null, target: null, place: null };
  switch (scope) {
    case 'workspace': {
      const id = Number(params.workspaceId);
      const [row] = await db
        .select({ name: workspace.name })
        .from(workspace)
        .where(eq(workspace.id, id));
      return row ? { workspaceId: id, target: row.name, place: null } : none;
    }
    case 'team': {
      const [row] = await db
        .select({ workspaceId: team.workspaceId, name: team.name })
        .from(team)
        .where(eq(team.id, Number(params.teamId)));
      return row ? { workspaceId: row.workspaceId, target: null, place: row.name } : none;
    }
    case 'project': {
      if (!userId) return none;
      const row = await getProjectByRef(String(params.projectKey), userId);
      if (!row) return none;
      return { workspaceId: await teamWorkspace(row.teamId), target: null, place: row.ref };
    }
    case 'webhook':
      return projectPlace(
        db
          .select({ projectId: webhook.projectId })
          .from(webhook)
          .where(eq(webhook.id, Number(params.webhookId))),
      );
    case 'action':
      return projectPlace(
        db
          .select({ projectId: projectAction.projectId })
          .from(projectAction)
          .where(eq(projectAction.id, Number(params.actionId))),
      );
    case 'instance':
      return none;
  }
}

async function teamWorkspace(teamId: number): Promise<number | null> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  return row?.workspaceId ?? null;
}

async function projectPlace(query: Promise<{ projectId: number }[]>): Promise<AuditPlace> {
  const [found] = await query;
  if (!found) return { workspaceId: null, target: null, place: null };
  const [row] = await db
    .select({ workspaceId: team.workspaceId, key: project.key, slug: team.slug, teamId: team.id })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, found.projectId));
  if (!row) return { workspaceId: null, target: null, place: null };
  return {
    workspaceId: row.workspaceId,
    target: null,
    place: `${row.slug ?? row.teamId}.${row.key}`,
  };
}

export interface NewAuditEvent extends AuditPlace {
  action: string;
  actor: { id: string; name: string | null; email: string | null } | null;
  details: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
}

export async function recordAuditEvent(event: NewAuditEvent): Promise<void> {
  await db.insert(auditEvent).values({
    workspaceId: event.workspaceId,
    actorUserId: event.actor?.id ?? null,
    actorName: event.actor?.name ?? null,
    actorEmail: event.actor?.email ?? null,
    action: event.action,
    target: event.target,
    place: event.place,
    details: event.details,
    ip: event.ip,
    userAgent: event.userAgent ? event.userAgent.slice(0, 300) : null,
  });
}

// A sign-in belongs to every workspace the account manages or works in, so each workspace's
// log shows its people signing in. An account in none is an instance event.
export async function workspacesOf(userId: string): Promise<number[]> {
  const rows = await db
    .selectDistinct({ id: team.workspaceId })
    .from(teamMember)
    .innerJoin(team, eq(team.id, teamMember.teamId))
    .where(eq(teamMember.userId, userId))
    .union(
      db
        .select({ id: workspaceManager.workspaceId })
        .from(workspaceManager)
        .where(eq(workspaceManager.userId, userId)),
    );
  return rows.map((row) => row.id);
}

export async function accountOf(
  userId: string,
): Promise<{ id: string; name: string | null; email: string | null } | null> {
  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  return row ?? null;
}

export interface AuditEventRow {
  id: number;
  workspaceId: number | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  target: string | null;
  place: string | null;
  details: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AuditQuery {
  // A workspace's events, or with `instance` every event; god's view.
  workspaceId: number | null;
  instance?: boolean;
  search?: string;
  from?: string;
  to?: string;
  before?: number;
  limit: number;
}

// Newest first, paged by id: entries arrive at the head while someone reads the list.
export async function listAuditEvents(
  query: AuditQuery,
): Promise<{ items: AuditEventRow[]; nextCursor: number | null }> {
  const conds: SQL[] = [];
  if (!query.instance) {
    conds.push(
      query.workspaceId === null
        ? isNull(auditEvent.workspaceId)
        : eq(auditEvent.workspaceId, query.workspaceId),
    );
  }
  if (query.before) conds.push(lt(auditEvent.id, query.before));
  if (query.from) conds.push(sql`${auditEvent.createdAt} >= ${query.from}::timestamptz`);
  if (query.to) conds.push(sql`${auditEvent.createdAt} < ${query.to}::timestamptz`);
  const term = query.search?.trim();
  if (term) {
    const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
    conds.push(
      or(
        ilike(auditEvent.action, like),
        ilike(auditEvent.actorName, like),
        ilike(auditEvent.actorEmail, like),
        ilike(auditEvent.target, like),
        ilike(auditEvent.place, like),
        ilike(auditEvent.ip, like),
      )!,
    );
  }
  const rows = await db
    .select()
    .from(auditEvent)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(auditEvent.id))
    .limit(query.limit + 1);
  const page = rows.slice(0, query.limit);
  return {
    items: page.map((row) => ({ ...row, createdAt: iso(row.createdAt) })),
    nextCursor: rows.length > query.limit ? page[page.length - 1]!.id : null,
  };
}

// Deletes what is past the window, in batches, so a first sweep of a large table does not
// hold one long transaction. Safe on several replicas: a row deleted twice is not there.
export async function pruneAuditEvents(): Promise<number> {
  const { retentionDays } = await getAuditSettings();
  let total = 0;
  for (;;) {
    const old = db
      .select({ id: auditEvent.id })
      .from(auditEvent)
      .where(sql`${auditEvent.createdAt} < now() - make_interval(days => ${retentionDays})`)
      .limit(5000);
    const deleted = await db
      .delete(auditEvent)
      .where(inArray(auditEvent.id, old))
      .returning({ id: auditEvent.id });
    total += deleted.length;
    if (deleted.length < 5000) return total;
  }
}
