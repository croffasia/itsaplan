import { db, initiative, project, projectMember, revision, teamMember } from '@repo/db';
import { and, eq, inArray, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import { getSpaceAccess, teamSpaceOf, workspaceSpaceOf } from '#modules/documents/space';
import { escapeLike, PG_INT_MAX } from '#shared/lib';
import { seesInitiativeOf } from '#modules/initiatives/access';
import { toMemberContext, type MemberRole } from '#modules/members/service';
import { reachedProjectIds, teamAccesses } from '#shared/access';
import { memberPermissions } from '#shared/member-roles';
import { hasPermission, type PermissionResource } from '#shared/permissions';
import { projectAccess, type ProjectGrant } from '#shared/workspace-roles';

// The revision engine's read side. The counters themselves are written by the
// triggers in migration 0070 — no application code bumps them, so a write moves
// the marker whichever process it came from.

// A scope kind a client may ask for: the key it maps to in the revision table and
// the resource the caller must be allowed to read to watch it. Project-wide and
// entity scopes use the supplied id. The inbox is per user, so the session user is
// added to its key here; clients never send or see it, and it needs no permission.
export interface ScopeKind {
  key: (id: number, userId: string) => string;
  resource: PermissionResource | null;
}

const scopeKind: Record<string, ScopeKind> = {
  board: { key: (projectId) => `board:${projectId}`, resource: 'work_items' },
  documents: { key: (projectId) => `documents:${projectId}`, resource: 'documents' },
  releases: { key: (teamId) => `releases:${teamId}`, resource: null },
  // A team's own Docs and the workspace's: read through spaceRevs, as they have no project.
  teamDocuments: { key: (teamId) => `team-documents:${teamId}`, resource: 'documents' },
  workspaceDocuments: {
    key: (workspaceId) => `workspace-documents:${workspaceId}`,
    resource: 'documents',
  },
  issue: { key: (issueId) => `issue:${issueId}`, resource: 'work_items' },
  initiative: {
    key: (initiativeId) => `initiative:${initiativeId}`,
    resource: 'initiatives',
  },
  agentRuns: { key: (projectId) => `runner-queue:${projectId}`, resource: 'ai_agents' },
  inbox: { key: (projectId, userId) => `inbox:${projectId}:${userId}`, resource: null },
};

let extensionKinds: Record<string, ScopeKind> = {};

// The scope kinds an extension adds, whose rows its own triggers move with `bump_rev`
// (migration 0070) under a project. Each call replaces the previous ones, and a kind the
// core has throws.
export function setScopeKinds(next: Record<string, ScopeKind> = {}): void {
  const taken = Object.keys(next).find(
    (kind) => Object.hasOwn(scopeKind, kind) || kind === 'runnerQueue',
  );
  if (taken) throw new Error(`Scope kind '${taken}' is taken`);
  extensionKinds = next;
}

// Own properties only: an inherited name like '__proto__' is not a kind.
export function scopeKindOf(kind: string): ScopeKind | undefined {
  if (Object.hasOwn(scopeKind, kind)) return scopeKind[kind];
  return Object.hasOwn(extensionKinds, kind) ? extensionKinds[kind] : undefined;
}

// A scope with no row has never changed; a client treats it the same as any other
// unchanged value, so it reads as "0".
export const NO_REV = '0';

// One scope to read: its key in the revision table and the resource it belongs to.
export interface ScopeRead {
  key: string;
  resource: PermissionResource | null;
}

function memberOrGranted(grantedTeams: number[]) {
  return or(
    isNotNull(projectMember.userId),
    grantedTeams.length > 0 ? inArray(project.teamId, grantedTeams) : undefined,
  );
}

// The markers a client is watching, in one query. A scope of a project the user neither
// belongs to nor reaches by a grant returns no row and reads as unchanged. A scope whose
// resource their access may not read is dropped the same way,
// so it also reads as unchanged.
export async function readRevs(
  wanted: ScopeRead[],
  userId: string,
  grants: Map<number, ProjectGrant>,
): Promise<Record<string, string>> {
  if (wanted.length === 0) return {};
  const grantedTeams = [...grants.keys()];
  const rows = await db
    .select({
      scope: revision.scope,
      rev: revision.rev,
      teamId: project.teamId,
      role: projectMember.role,
      permissions: memberPermissions(),
    })
    .from(revision)
    .innerJoin(project, eq(project.id, revision.projectId))
    .leftJoin(
      projectMember,
      and(eq(projectMember.projectId, revision.projectId), eq(projectMember.userId, userId)),
    )
    .where(
      and(
        inArray(
          revision.scope,
          wanted.map((w) => w.key),
        ),
        memberOrGranted(grantedTeams),
      ),
    );

  const resources = new Map(wanted.map((w) => [w.key, w.resource]));
  const out: Record<string, string> = {};
  for (const row of rows) {
    const resource = resources.get(row.scope);
    if (resource) {
      const member = row.role ? toMemberContext(row.role as MemberRole, row.permissions) : null;
      const access = projectAccess(member, grants.get(row.teamId) ?? null);
      if (!access || !hasPermission(access.permissions, resource, 'read')) continue;
    }
    out[row.scope] = String(row.rev);
  }
  Object.assign(
    out,
    await initiativeRevs(wanted, userId),
    await spaceRevs(wanted, userId),
    await releaseRevs(wanted, userId),
  );
  return out;
}

async function releaseRevs(wanted: ScopeRead[], userId: string): Promise<Record<string, string>> {
  const ids = wanted.flatMap(({ key }) => {
    const match = /^releases:(\d+)$/.exec(key);
    return match && Number(match[1]) <= PG_INT_MAX ? [Number(match[1])] : [];
  });
  if (!ids.length) return {};
  const access = await teamAccesses(ids, userId);
  const scopes = [...access]
    .filter(([, member]) => member.role !== 'agent')
    .map(([id]) => `releases:${id}`);
  if (!scopes.length) return {};
  const rows = await db
    .select({ scope: revision.scope, rev: revision.rev })
    .from(revision)
    .where(and(inArray(revision.scope, scopes), isNull(revision.projectId)));
  return Object.fromEntries(rows.map(({ scope, rev }) => [scope, String(rev)]));
}

// The markers of a team's own Docs and of the workspace's: whoever reads the space reads them.
async function spaceRevs(wanted: ScopeRead[], userId: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const { key } of wanted) {
    const match = /^(team|workspace)-documents:(\d+)$/.exec(key);
    if (!match) continue;
    const id = Number(match[2]);
    const space = match[1] === 'team' ? await teamSpaceOf(id) : await workspaceSpaceOf(id);
    if (!space || !(await getSpaceAccess(space, userId))) continue;
    const [row] = await db
      .select({ rev: revision.rev })
      .from(revision)
      .where(and(eq(revision.scope, key), isNull(revision.projectId)));
    if (row) out[key] = String(row.rev);
  }
  return out;
}

// An initiative's marker has no project: whoever sees the initiative reads it.
async function initiativeRevs(
  wanted: ScopeRead[],
  userId: string,
): Promise<Record<string, string>> {
  const ids = wanted.flatMap((w) => {
    const match = /^initiative:(\d+)$/.exec(w.key);
    return match ? [Number(match[1])] : [];
  });
  if (ids.length === 0) return {};
  const rows = await db
    .select({
      scope: revision.scope,
      rev: revision.rev,
      id: initiative.id,
      workspaceId: initiative.workspaceId,
      teamId: initiative.teamId,
    })
    .from(initiative)
    .innerJoin(revision, eq(revision.scope, sql`'initiative:' || ${initiative.id}`))
    .where(inArray(initiative.id, ids));
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (await seesInitiativeOf(row, userId)) out[row.scope] = String(row.rev);
  }
  return out;
}

// The session user's requests to join workspaces: it moves when one is asked or answered.
export async function joinRequestsRevision(userId: string): Promise<string> {
  const [row] = await db
    .select({ rev: revision.rev })
    .from(revision)
    .where(eq(revision.scope, `join-requests:${userId}`));
  return row ? String(row.rev) : NO_REV;
}

// One marker for the approval requests of every team whose agents may ask the user: it moves with
// any request there, the ones the user does not read included.
export async function approvalsRevision(
  userId: string,
  grants: Map<number, ProjectGrant>,
): Promise<string> {
  const teams = await db
    .select({ id: teamMember.teamId })
    .from(teamMember)
    .where(eq(teamMember.userId, userId))
    .union(
      db
        .select({ id: project.teamId })
        .from(projectMember)
        .innerJoin(project, eq(project.id, projectMember.projectId))
        .where(eq(projectMember.userId, userId)),
    );
  const ids = new Set([...teams.map((row) => row.id), ...grants.keys()]);
  if (ids.size === 0) return NO_REV;
  const rows = await db
    .select({ scope: revision.scope, rev: revision.rev })
    .from(revision)
    .where(
      inArray(
        revision.scope,
        [...ids].map((id) => `team-approvals:${id}`),
      ),
    )
    .orderBy(revision.scope);
  if (rows.length === 0) return NO_REV;
  return rows.map((row) => `${row.scope.split(':')[1]}=${row.rev}`).join(',');
}

// One marker for the session user's inbox in every project they can read, and for the pages of
// teams and workspaces, so the app badge watches a single scope however many projects there are.
// It lists each marker, so it moves when any inbox moves and when a project is gained or lost.
export async function inboxAllRevision(
  userId: string,
  grants: Map<number, ProjectGrant>,
): Promise<string> {
  const rows = await db
    .select({ projectId: project.id, rev: revision.rev })
    .from(project)
    .innerJoin(revision, eq(revision.scope, sql`'inbox:' || ${project.id} || ':' || ${userId}`))
    .where(inArray(project.id, reachedProjectIds(userId, [...grants.keys()])))
    .orderBy(project.id);
  const spaces = await db
    .select({ scope: revision.scope, rev: revision.rev })
    .from(revision)
    .where(
      and(
        isNull(revision.projectId),
        like(revision.scope, `workspace-inbox:%:${escapeLike(userId)}`),
      ),
    )
    .orderBy(revision.scope);
  const markers = [
    ...rows.map((row) => `${row.projectId}=${row.rev}`),
    ...spaces.map((row) => `w${row.scope.split(':')[1]}=${row.rev}`),
  ];
  return markers.length === 0 ? NO_REV : markers.join(',');
}
