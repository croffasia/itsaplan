import { isAccountDeactivated } from '@repo/auth';
import {
  db,
  type DbExecutor,
  agentSchedule,
  noteBoard,
  noteBoardMember,
  project,
  projectMember,
  teamMember,
  teamRole,
  projectColumn,
  projectDocument,
  projectDocumentMember,
  team,
  user,
  aiAgent,
  userPreference,
} from '@repo/db';
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { DEFAULT_TIMEZONE } from '#modules/user-preferences/service';
import { memberPermissions } from '#shared/member-roles';
import {
  defaultMemberPermissions,
  effectivePermissions,
  fullPermissions,
  hasPermission,
  normalizePermissions,
  type Permissions,
} from '#shared/permissions';
import { mergePermissions } from '#shared/workspace-roles';

// Data access for project membership: which users can reach a project and their
// role in it ("owner" or "member"). Access checks resolve the owning project of
// any entity and look for the current user here.

export type MemberRole = 'owner' | 'member';

// How a membership came about. 'scim' rows are owned by the group reconciliation,
// which rewrites them on every sync, so they are not editable by hand.
export type MemberSource = 'invite' | 'scim';

export interface MemberRow {
  userId: string;
  name: string;
  email: string;
  // The handle they are mentioned by, @username. An agent's bot user is written by
  // a direct insert and never gets one of its own, so it carries the agent's handle.
  username: string | null;
  // The zone this member reads timestamps in. Falls back to the same default as
  // their preferences do while they have not chosen one.
  timezone: string;
  image: string | null;
  role: MemberRole;
  // The custom role assigned to a member, or null. Owners bypass roles, so their
  // roleId is always null.
  roleId: number | null;
  roleName: string | null;
  // What this member does in the project, free text set by an owner. Empty when unset.
  description: string;
  // True when this member is an AI agent's bot user (has an ai_agent row). An agent
  // joins by agent creation or from this list rather than by an invite, and its role
  // in the project is set here like a person's.
  isAgent: boolean;
  source: MemberSource;
  createdAt: string;
}

// Someone who can be put in a project without an invite: a member of the team that
// owns it who is not in the project yet.
export interface MemberCandidate {
  userId: string;
  name: string;
  email: string;
  username: string | null;
  image: string | null;
  // True when this candidate is an AI agent's bot user. Its email is an internal
  // address nobody reads, so the picker marks the agent rather than showing it.
  isAgent: boolean;
}

// A member's effective access in a project: the owner/member flag plus the
// resolved permission matrix. Owners get the full matrix; a member resolves it
// from the roles they hold (shared/member-roles), falling back to the default
// member matrix when no role is set.
export interface MemberContext {
  role: MemberRole;
  permissions: Permissions;
}

// Where a membership came from, or null when the user is not a member. Read by the
// routes that edit a membership, which refuse to touch a row SCIM owns.
export async function getMembershipSource(
  projectId: number,
  userId: string,
): Promise<MemberSource | null> {
  const rows = await db
    .select({ source: projectMember.source })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));
  return rows[0] ? (rows[0].source as MemberSource) : null;
}

// The current user's role in a project, or null when they are not a member.
export async function getMembership(projectId: number, userId: string): Promise<MemberRole | null> {
  const rows = await db
    .select({ role: projectMember.role })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));
  return rows[0] ? (rows[0].role as MemberRole) : null;
}

function assignmentEligibility(member?: { active: boolean | null }) {
  if (!member) return 'not_member';
  return isAccountDeactivated(member) ? 'inactive' : 'assignable';
}

export async function getAssignmentEligibility(projectId: number, userId: string) {
  const [member] = await db
    .select({ active: user.active })
    .from(projectMember)
    .innerJoin(user, eq(user.id, projectMember.userId))
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));
  return assignmentEligibility(member);
}

export function assertAssignmentEligibility(
  eligibility: Awaited<ReturnType<typeof getAssignmentEligibility>>,
  unchanged = false,
  field = 'Assignee',
): void {
  if (eligibility === 'not_member') throw new HttpError(400, field + ' must be a project member');
  if (eligibility === 'inactive' && !unchanged)
    throw new HttpError(400, field + ' must be an active account');
}

export async function assertAssignableMember(
  projectId: number,
  userId?: string | null,
  currentUserId?: string | null,
  field?: string,
): Promise<void> {
  if (userId) {
    assertAssignmentEligibility(
      await getAssignmentEligibility(projectId, userId),
      userId === currentUserId,
      field,
    );
  }
}

// `held` is what memberPermissions reads: one role's matrix, those of several, or null. The
// result is what the roles grant: a workspace grant may still add to it (see projectAccess).
export function toMemberContext(role: MemberRole, held: unknown): MemberContext {
  if (role === 'owner') return { role, permissions: fullPermissions() };
  if (!held) return { role, permissions: defaultMemberPermissions() };
  if (!Array.isArray(held)) return { role, permissions: normalizePermissions(held) };
  return { role, permissions: mergePermissions(...held.map(normalizePermissions)) };
}

// The current user's role and resolved permission matrix in a project, or null
// when they are not a member. This is the single lookup behind assertPermission.
export async function getMemberContext(
  projectId: number,
  userId: string,
): Promise<MemberContext | null> {
  const rows = await db
    .select({
      role: projectMember.role,
      permissions: memberPermissions(),
    })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));
  const r = rows[0];
  return r ? toMemberContext(r.role as MemberRole, r.permissions) : null;
}

// A user's resolved matrix in each project of the team they are a member of.
export async function getProjectPermissions(
  teamId: number,
  userId: string,
): Promise<{ projectId: number; permissions: Permissions }[]> {
  const rows = await db
    .select({
      projectId: project.id,
      role: projectMember.role,
      permissions: memberPermissions(),
    })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(and(eq(project.teamId, teamId), eq(projectMember.userId, userId)));
  return rows.map((row) => ({
    projectId: row.projectId,
    permissions: effectivePermissions(
      toMemberContext(row.role as MemberRole, row.permissions).permissions,
    ),
  }));
}

// The access a user has across a team: the permissions of their project memberships
// in it, merged. Permissions are only ever assigned per project, so this is what a
// team-scoped resource checks for a member who is neither owner nor manager of the
// team. Owning one of the projects carries the full matrix into the merge, which is
// what lets a project owner manage the resources the team holds for all of them.
// Someone who is a member of no project of the team gets an empty matrix.
export async function getTeamPermissions(teamId: number, userId: string): Promise<Permissions> {
  const projects = await getProjectPermissions(teamId, userId);
  return mergePermissions(...projects.map(({ permissions }) => permissions));
}

// Every member's resolved access in the project, keyed by user id — getMemberContext
// in bulk, for a caller that judges several people at once (agents included: their
// bot user is a member like any other).
export async function listMemberContexts(projectId: number): Promise<Map<string, MemberContext>> {
  const rows = await db
    .select({
      userId: projectMember.userId,
      role: projectMember.role,
      permissions: memberPermissions(),
    })
    .from(projectMember)
    .where(eq(projectMember.projectId, projectId));
  return new Map(rows.map((r) => [r.userId, toMemberContext(r.role as MemberRole, r.permissions)]));
}

// A candidate an issue can be assigned to: a project member (a real user) or an
// AI agent (its bot user). Both are `user` rows, so assignment and authorship use
// user.id uniformly; `kind` lets the UI group "Members" and "AI Agents".
export interface AssigneeCandidate {
  userId: string;
  name: string;
  email: string;
  // The handle they are mentioned by, @username. Null for a member who has none.
  username: string | null;
  image: string | null;
  kind: 'member' | 'agent';
  agentKind: 'external' | 'internal' | null;
  // For a member: their owner/member flag and their project description, so callers
  // (the agent tool) can pick who to tag. Null for an agent.
  role: MemberRole | null;
  description: string | null;
  // The user an 'owner'-scoped external agent works for: only their runs reach its
  // runner, so delegating it to anyone else does nothing. Null for everyone else.
  restrictedToUserId: string | null;
  // Whether @-mentioning this agent starts a run. Null for a person, whom a mention
  // always reaches as a notification.
  respondsToMention: boolean | null;
  canReadWorkItems: boolean;
  // Existing assignments and filters still resolve candidates that cannot take new work.
  canAssign: boolean;
}

export async function listAssigneeCandidates(projectId: number): Promise<AssigneeCandidate[]> {
  const [memberRows, agentRows] = await Promise.all([
    db
      .select({
        userId: projectMember.userId,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        active: user.active,
        role: projectMember.role,
        permissions: memberPermissions(),
        description: projectMember.description,
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      // An agent's bot user also holds a project_member row (that is how it gets its
      // permissions). It is listed below as kind 'agent', so it is excluded here to
      // keep the member candidates real people only. Same agent test as listMembers.
      .leftJoin(aiAgent, eq(aiAgent.userId, projectMember.userId))
      .where(and(eq(projectMember.projectId, projectId), isNull(aiAgent.id))),
    db
      .select({
        userId: aiAgent.userId,
        name: user.name,
        email: user.email,
        username: aiAgent.username,
        image: user.image,
        active: user.active,
        agentKind: aiAgent.kind,
        ownerUserId: aiAgent.ownerUserId,
        runnerScope: aiAgent.runnerScope,
        triggerOnMention: aiAgent.triggerOnMention,
      })
      .from(aiAgent)
      .innerJoin(user, eq(user.id, aiAgent.userId))
      // The agents working in the project: the ones its member list holds. An agent of
      // the team that is not a member is not offered, because the API refuses it.
      .innerJoin(
        projectMember,
        and(eq(projectMember.userId, aiAgent.userId), eq(projectMember.projectId, projectId)),
      ),
  ]);
  return toAssigneeCandidates(memberRows, agentRows);
}

interface CandidateUser {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  active: boolean | null;
}

// One project's people and agents as assignee candidates, in name order. listAssigneeCandidates
// and the project scaffold read the rows their own way.
export function toAssigneeCandidates(
  memberRows: (CandidateUser & {
    username: string | null;
    role: string;
    // As memberPermissions reads it; toMemberContext resolves it.
    permissions: unknown;
    description: string | null;
  })[],
  agentRows: (CandidateUser & {
    username: string;
    agentKind: string;
    ownerUserId: string | null;
    runnerScope: string;
    triggerOnMention: boolean;
  })[],
): AssigneeCandidate[] {
  const members: AssigneeCandidate[] = memberRows.map((r) => {
    const context = toMemberContext(r.role as MemberRole, r.permissions);
    return {
      userId: r.userId,
      name: r.name,
      email: r.email,
      username: r.username,
      image: r.image,
      canAssign: assignmentEligibility(r) === 'assignable',
      kind: 'member',
      agentKind: null,
      role: r.role as MemberRole,
      description: r.description,
      restrictedToUserId: null,
      respondsToMention: null,
      canReadWorkItems:
        context.role === 'owner' || hasPermission(context.permissions, 'work_items', 'read'),
    };
  });
  const agents: AssigneeCandidate[] = agentRows.map((r) => ({
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username,
    image: r.image,
    canAssign: assignmentEligibility(r) === 'assignable',
    kind: 'agent',
    agentKind: r.agentKind as 'external' | 'internal',
    role: null,
    description: null,
    restrictedToUserId: r.runnerScope === 'owner' ? r.ownerUserId : null,
    respondsToMention: r.triggerOnMention,
    canReadWorkItems: false,
  }));
  return [...members, ...agents].sort((a, b) => a.name.localeCompare(b.name));
}

// Which members a list asks for: everyone, the people, or the AI agents' bot users.
export type MemberKind = 'all' | 'human' | 'agent';

// The filters of a member list. The search term is matched against the name, the
// address and the handle — the three the list shows.
export interface MemberFilters {
  search?: string;
  kind?: MemberKind;
}

// Filters on the joined user and agent rows alone, so any member query that joins both
// can reuse it.
export function matchesFilters({ search, kind }: MemberFilters) {
  const term = search?.trim();
  return and(
    term
      ? or(
          ilike(user.name, `%${term}%`),
          ilike(user.email, `%${term}%`),
          ilike(user.username, `%${term}%`),
          ilike(aiAgent.username, `%${term}%`),
        )
      : undefined,
    kind === 'human' ? isNull(aiAgent.id) : undefined,
    kind === 'agent' ? isNotNull(aiAgent.id) : undefined,
  );
}

// How many members match, ignoring the page window, so the two agree.
async function countMembers(projectId: number, filters: MemberFilters = {}): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(projectMember)
    .innerJoin(user, eq(user.id, projectMember.userId))
    .leftJoin(aiAgent, eq(aiAgent.userId, projectMember.userId))
    .where(and(eq(projectMember.projectId, projectId), matchesFilters(filters)));
  return rows[0]?.count ?? 0;
}

// How a member list is ordered. 'newest' is the members page, where who joined last is
// what a reader checks after filling a project; 'owners' puts the owners in front of it,
// for a reader whose first question is who runs the project. Both order in the database,
// so a page past the first carries the same rule as the first. Members added in one
// transaction share createdAt, so the user id breaks the tie to keep page boundaries stable.
type MemberOrder = 'newest' | 'owners';

function memberOrderBy(order: MemberOrder) {
  const newest = [desc(projectMember.createdAt), desc(projectMember.userId)];
  return order === 'owners' ? [desc(eq(projectMember.role, 'owner')), ...newest] : newest;
}

function selectMembers(projectId: number, filters: MemberFilters, order: MemberOrder) {
  return db
    .select({
      userId: projectMember.userId,
      name: user.name,
      email: user.email,
      username: user.username,
      image: user.image,
      timezone: userPreference.timezone,
      role: projectMember.role,
      roleId: projectMember.roleId,
      roleName: teamRole.name,
      description: projectMember.description,
      source: projectMember.source,
      agentId: aiAgent.id,
      agentUsername: aiAgent.username,
      createdAt: projectMember.createdAt,
    })
    .from(projectMember)
    .innerJoin(user, eq(user.id, projectMember.userId))
    .leftJoin(teamRole, eq(teamRole.id, projectMember.roleId))
    .leftJoin(aiAgent, eq(aiAgent.userId, projectMember.userId))
    .leftJoin(userPreference, eq(userPreference.userId, projectMember.userId))
    .where(and(eq(projectMember.projectId, projectId), matchesFilters(filters)))
    .orderBy(...memberOrderBy(order));
}

type SelectedMember = Awaited<ReturnType<typeof selectMembers>>[number];

function mapMembers(rows: SelectedMember[]): MemberRow[] {
  return rows.map((r) => ({
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username ?? r.agentUsername,
    image: r.image,
    timezone: r.timezone ?? DEFAULT_TIMEZONE,
    role: r.role as MemberRole,
    roleId: r.roleId,
    roleName: r.roleName,
    description: r.description,
    isAgent: r.agentId !== null,
    source: r.source as MemberSource,
    createdAt: iso(r.createdAt),
  }));
}

// One page of the project's members, with how many match the filters. The count is
// taken beside the window, not from it: a page past the end still has to say how many
// there are.
export async function listMembersPage(
  projectId: number,
  options: MemberFilters & { limit: number; offset: number; order?: MemberOrder },
): Promise<{ items: MemberRow[]; total: number }> {
  const [rows, total] = await Promise.all([
    selectMembers(projectId, options, options.order ?? 'newest')
      .limit(options.limit)
      .offset(options.offset),
    countMembers(projectId, options),
  ]);
  return { items: mapMembers(rows), total };
}

// Every member of the project. Not exposed over HTTP — god mode's project detail
// reads them all to pair each with the context it shows.
export async function listAllMembers(projectId: number): Promise<MemberRow[]> {
  return mapMembers(await selectMembers(projectId, {}, 'newest'));
}

// Sets a member's project description (what they do). Returns false when the user is
// not a member of the project.
export async function setMemberDescription(
  projectId: number,
  userId: string,
  description: string,
): Promise<boolean> {
  const updated = await db
    .update(projectMember)
    .set({ description })
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)))
    .returning({ userId: projectMember.userId });
  return updated.length > 0;
}

// Adds a member of the team to one of its projects. Returns false when they are
// already in the project, which the route answers with a 409 rather than quietly
// changing the role they are on.
export async function addMember(
  project: { id: number; teamId: number },
  userId: string,
  role: MemberRole,
  roleId: number | null,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Ending a team membership drops the project memberships under this lock. Without
    // it, an add that overlaps the removal writes its row after the drop, and the row
    // outlives the team membership it stands on.
    await tx.select({ id: team.id }).from(team).where(eq(team.id, project.teamId)).for('update');
    const [member] = await tx
      .select({ userId: teamMember.userId })
      .from(teamMember)
      .where(and(eq(teamMember.teamId, project.teamId), eq(teamMember.userId, userId)));
    if (!member) throw new HttpError(400, "This user is not a member of the project's team");
    const inserted = await tx
      .insert(projectMember)
      .values({ projectId: project.id, userId, role, roleId })
      .onConflictDoNothing()
      .returning({ userId: projectMember.userId });
    if (inserted.length > 0) {
      const [agent] = await tx
        .select({ id: aiAgent.id })
        .from(aiAgent)
        .where(eq(aiAgent.userId, userId));
      if (agent) {
        await tx
          .update(agentSchedule)
          .set({ emailUidValidity: null, emailLastUid: null, emailNextCheckAt: new Date() })
          .where(
            and(
              eq(agentSchedule.agentId, agent.id),
              eq(agentSchedule.projectId, project.id),
              eq(agentSchedule.type, 'email'),
              eq(agentSchedule.status, 'active'),
            ),
          );
      }
    }
    return inserted.length > 0;
  });
}

// The team's members who are not in the project yet: who can be added to it straight
// away, without an invite.
export async function listMemberCandidates(
  projectId: number,
  teamId: number,
): Promise<MemberCandidate[]> {
  const rows = await db
    .select({
      userId: teamMember.userId,
      name: user.name,
      email: user.email,
      username: user.username,
      agentId: aiAgent.id,
      agentUsername: aiAgent.username,
      image: user.image,
    })
    .from(teamMember)
    .innerJoin(user, eq(user.id, teamMember.userId))
    .leftJoin(aiAgent, eq(aiAgent.userId, teamMember.userId))
    .where(
      and(
        eq(teamMember.teamId, teamId),
        notExists(
          db
            .select({ one: sql`1` })
            .from(projectMember)
            .where(
              and(
                eq(projectMember.projectId, projectId),
                eq(projectMember.userId, teamMember.userId),
              ),
            ),
        ),
      ),
    )
    .orderBy(user.name);
  return rows.map((r) => ({
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username ?? r.agentUsername,
    image: r.image,
    isAgent: r.agentId !== null,
  }));
}

// The API checks permissions against the target's role. SCIM only changes its own rows.
type ExpectedMember = MemberRole | 'scim';

async function canChangeMembership(
  tx: DbExecutor,
  projectId: number,
  userId: string,
  expected: ExpectedMember,
  nextRole: MemberRole | null,
): Promise<boolean> {
  // Team removal holds this same lock while checking and removing project owners.
  await tx
    .select({ id: team.id })
    .from(team)
    .innerJoin(project, eq(project.teamId, team.id))
    .where(eq(project.id, projectId))
    .for('update', { of: team });
  const [current] = await tx
    .select({ role: projectMember.role, source: projectMember.source })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));

  if (expected === 'scim') {
    if (current?.source !== 'scim') return false;
  } else {
    if (!current) throw new HttpError(404, 'Member not found');
    if (current.source === 'scim') throw new HttpError(409, 'This membership is managed by SCIM');
    if (current.role !== expected) throw new HttpError(409, 'The membership changed. Try again.');
  }

  if (
    current.role === 'owner' &&
    nextRole !== 'owner' &&
    (await countOwners(projectId, tx)) === 1
  ) {
    if (expected === 'scim') return false;
    throw new HttpError(400, 'A project must have at least one owner');
  }
  return true;
}

export async function setMembership(
  projectId: number,
  userId: string,
  role: MemberRole,
  roleId: number | null,
  expected: ExpectedMember,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await canChangeMembership(tx, projectId, userId, expected, role))) return;
    await tx
      .update(projectMember)
      .set({ role, roleId })
      .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));
  });
}

// Someone a private note board or Docs page can be shared with. `canAccess` is whether
// their role lets them read that section at all: without it a grant changes nothing,
// since every route of the section still checks the permission matrix.
export interface AccessCandidate {
  userId: string;
  name: string;
  image: string | null;
  kind: 'member' | 'agent';
  canAccess: boolean;
}

export async function listAccessCandidates(
  projectId: number,
  resource: 'documents' | 'note_boards',
): Promise<AccessCandidate[]> {
  const [candidates, contexts] = await Promise.all([
    listAssigneeCandidates(projectId),
    listMemberContexts(projectId),
  ]);
  return candidates.map((candidate) => {
    const permissions = contexts.get(candidate.userId)?.permissions;
    return {
      userId: candidate.userId,
      name: candidate.name,
      image: candidate.image,
      kind: candidate.kind,
      canAccess: permissions ? hasPermission(permissions, resource, 'read') : false,
    };
  });
}

// Ends what was shared with a person in the projects: private Docs pages and note boards.
// Neither a later return nor a rank in the team may bring that access back.
export async function dropShares(
  tx: Pick<typeof db, 'delete' | 'select'>,
  userId: string,
  projectIds: number[] | SQLWrapper,
): Promise<void> {
  await tx
    .delete(projectDocumentMember)
    .where(
      and(
        eq(projectDocumentMember.userId, userId),
        inArray(
          projectDocumentMember.documentId,
          tx
            .select({ id: projectDocument.id })
            .from(projectDocument)
            .where(inArray(projectDocument.projectId, projectIds)),
        ),
      ),
    );
  await tx
    .delete(noteBoardMember)
    .where(
      and(
        eq(noteBoardMember.userId, userId),
        inArray(
          noteBoardMember.boardId,
          tx
            .select({ id: noteBoard.id })
            .from(noteBoard)
            .where(inArray(noteBoard.projectId, projectIds)),
        ),
      ),
    );
}

export async function removeMember(
  projectId: number,
  userId: string,
  expected: ExpectedMember,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await canChangeMembership(tx, projectId, userId, expected, null))) return false;
    await tx
      .delete(projectMember)
      .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)));
    await dropShares(tx, userId, [projectId]);
    // A column cannot keep assigning issues to someone who is no longer a member:
    // the same assignment sent as a patch would be refused.
    await tx
      .update(projectColumn)
      .set({ autoAssignUserId: null })
      .where(
        and(eq(projectColumn.projectId, projectId), eq(projectColumn.autoAssignUserId, userId)),
      );
    return true;
  });
}

export async function countOwners(projectId: number, executor: DbExecutor = db): Promise<number> {
  return executor.$count(
    projectMember,
    and(eq(projectMember.projectId, projectId), eq(projectMember.role, 'owner')),
  );
}
