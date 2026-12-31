import {
  db,
  aiAgent,
  teamInvite,
  teamMember,
  projectMember,
  teamRole,
  team,
  project,
  user,
  workspace,
} from '@repo/db';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { getAuthSettings, inviteValidSince } from '@repo/auth';
import { HttpError, iso, likePattern, pgErrorCode } from '#shared/lib';
import { assertTeamOpen, isTeamLocked, lockedWorkspaceIds } from '#shared/workspace-locks';
import { getProjectAccess, getTeamAccess } from '#shared/access';
import { teamRef } from '#modules/teams/ref';
import { getMembership, type MemberRole } from '#modules/members/service';
import { getDefaultRoleId } from '#modules/roles/service';
import { assertSeatFree, getTeamMembership, runsTeam, type TeamRole } from '#modules/teams/service';
import { isInviteEmailAllowed } from './email-policy';

// Data access for invites. An invite is a token-addressed grant of membership in a
// team, and — when it names a project — in that project too. Creating one requires
// standing in the team or the project (see the routes); accepting it (email must
// match the session) creates the team_member row and, for a project invite, the
// project_member row.

export type InviteStatus = 'pending' | 'accepted' | 'rejected';

// The rank an invite puts its invitee on in the team.
export type InviteTeamRole = TeamRole;

// The standings a team rank outranks. An invite never lowers a rank, so accepting one
// only rewrites a membership below the rank it grants.
const OUTRANKED: Record<TeamRole, TeamRole[]> = {
  owner: ['manager', 'member'],
  manager: ['member'],
  member: [],
};

// Row shown to whoever manages invites. Includes the token so they can share the
// link, and who sent it.
export interface InviteRow {
  id: number;
  token: string;
  email: string;
  teamRole: InviteTeamRole;
  // The project the invitee joins along with the team, or null for an invite into
  // the team alone.
  projectKey: string | null;
  projectName: string | null;
  // The role in that project. Null when the invite names no project.
  role: MemberRole | null;
  // The custom role a project member joins on. roleId is null when the invite falls
  // back to the default role; roleName resolves it for display. A project
  // owner has both null.
  roleId: number | null;
  roleName: string | null;
  status: InviteStatus;
  createdAt: string;
  // When a pending invite expires; null once resolved or when invites never expire.
  expiresAt: string | null;
  respondedAt: string | null;
  invitedByName: string | null;
  invitedByEmail: string | null;
}

// A row of an invite listing. The token is null where the viewer could not have issued
// the invite: whoever holds the link can register the invited address and accept it.
// cannotBeAccepted marks a pending invite whose sender no longer holds the standing its
// ranks take: accept re-checks it and answers 409, so the link is not handed out either.
export type ListedInvite = Omit<InviteRow, 'token'> & {
  token: string | null;
  cannotBeAccepted: boolean;
};

// Row shown to the invitee opening the link, with enough context to decide. Never
// exposes the internal project id; the team is named by its ref, which the project's
// own URLs carry.
export interface InviteView {
  token: string;
  teamName: string;
  teamImage: string | null;
  teamRef: string;
  workspaceSlug: string;
  projectKey: string | null;
  projectName: string | null;
  email: string;
  teamRole: InviteTeamRole;
  role: MemberRole | null;
  roleId: number | null;
  roleName: string | null;
  status: InviteStatus;
  createdAt: string;
  // A pending invite past its validity: the screen says so instead of offering to accept.
  expired: boolean;
  // The same for an invite into a locked workspace, which cannot be accepted until it opens.
  locked: boolean;
  // Whether the invited email already has an account. Lets the accept screen
  // open in sign-in mode instead of registration. Scoped to the one email bound
  // to this (unguessable) token, so it is not a general existence oracle.
  hasAccount: boolean;
}

// Where an invitee landed once the invite was accepted.
export interface AcceptedInvite {
  teamName: string;
  teamRef: string;
  workspaceSlug: string;
  projectKey: string | null;
  projectName: string | null;
  role: MemberRole | null;
}

export interface NewInvite {
  teamId: number;
  projectId: number | null;
  email: string;
  teamRole: InviteTeamRole;
  // The role in the project, for an invite that names one.
  projectRole: MemberRole | null;
  roleId: number | null;
  invitedByUserId: string;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

// The manager-facing shape of an invite, resolving the project, the custom role and
// the sender. Every listing selects through this.
function selectInvites() {
  return db
    .select({
      id: teamInvite.id,
      token: teamInvite.token,
      teamId: teamInvite.teamId,
      projectId: teamInvite.projectId,
      email: teamInvite.email,
      teamRole: teamInvite.teamRole,
      projectKey: project.key,
      projectName: project.name,
      role: teamInvite.projectRole,
      roleId: teamInvite.roleId,
      roleName: teamRole.name,
      status: teamInvite.status,
      createdAt: teamInvite.createdAt,
      respondedAt: teamInvite.respondedAt,
      invitedByName: user.name,
      invitedByEmail: user.email,
      invitedByUserId: teamInvite.invitedByUserId,
    })
    .from(teamInvite)
    .leftJoin(project, eq(project.id, teamInvite.projectId))
    .leftJoin(user, eq(user.id, teamInvite.invitedByUserId))
    .leftJoin(teamRole, eq(teamRole.id, teamInvite.roleId));
}

type InviteSelection = Awaited<ReturnType<ReturnType<typeof selectInvites>['execute']>>[number];

const DAY_MS = 24 * 60 * 60 * 1000;

function expiresAt(createdAt: Date, status: string, ttlDays: number): string | null {
  if (status !== 'pending' || ttlDays <= 0) return null;
  return iso(new Date(createdAt.getTime() + ttlDays * DAY_MS));
}

const inviteTtlDays = async () => (await getAuthSettings()).inviteTtlDays;

function toRow(r: InviteSelection, ttlDays: number): InviteRow {
  return {
    id: r.id,
    token: r.token,
    email: r.email,
    teamRole: r.teamRole as InviteTeamRole,
    projectKey: r.projectKey,
    projectName: r.projectName,
    role: r.role as MemberRole | null,
    roleId: r.roleId,
    roleName: r.roleName,
    status: r.status as InviteStatus,
    createdAt: iso(r.createdAt),
    expiresAt: expiresAt(r.createdAt, r.status, ttlDays),
    respondedAt: r.respondedAt ? iso(r.respondedAt) : null,
    invitedByName: r.invitedByName,
    invitedByEmail: r.invitedByEmail,
  };
}

// The account behind an email, or undefined when nobody signed up with it. The invite
// email is stored normalized (lowercase); the account email is compared
// case-insensitively because better-auth does not guarantee it is lowercased.
async function findAccount(email: string): Promise<{ id: string } | undefined> {
  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, email))
    .limit(1);
  return account;
}

// An address already inside the team takes no invite. Accepting one rewrites the
// membership the account already holds, which is how a project's last owner would be
// demoted to member; a team member reaches a project through its member list instead.
async function assertInvitable(input: NewInvite, email: string): Promise<void> {
  const account = await findAccount(email);
  if (!(await isInviteEmailAllowed(input.teamId, email, account != null))) {
    throw new HttpError(
      400,
      'Addresses at this domain cannot be invited here',
      'EMAIL_DOMAIN_NOT_ALLOWED',
    );
  }
  if (!account) return;

  if (input.projectId != null && (await getMembership(input.projectId, account.id))) {
    throw new HttpError(
      409,
      'This user is already a member of the project',
      'ALREADY_PROJECT_MEMBER',
    );
  }
  if (await getTeamMembership(input.teamId, account.id)) {
    throw new HttpError(
      409,
      input.projectId == null
        ? 'This user is already a member of the team'
        : 'This user is already in the team. Add them to the project from its member list.',
      'ALREADY_TEAM_MEMBER',
    );
  }
}

// The ranks an invite hands out, and the sender it is checked against. Read when the
// invite is created and again when it is accepted: the standing that issued the link
// can be gone by the time the invitee opens it, and a link must not outlive it.
//
// Project ownership takes an owner of the project or someone who runs the team that
// owns it — the standing members/ asks for, since an owner bypasses the role matrix.
// A team rank above 'member' takes a team owner. Everything else takes nothing beyond
// the route's own guard.
export async function mayGrantInviteRanks(
  invite: {
    teamId: number;
    projectId: number | null;
    teamRole: string;
    projectRole: string | null;
  },
  senderId: string | null,
): Promise<boolean> {
  const grantsTeamRank = invite.teamRole !== 'member';
  const grantsProjectOwner = invite.projectRole === 'owner';
  if (!grantsTeamRank && !grantsProjectOwner) return true;
  if (!senderId) return false;

  const standing = (await getTeamAccess(invite.teamId, senderId))?.role ?? null;
  if (grantsTeamRank && standing !== 'owner') return false;
  if (grantsProjectOwner && !runsTeam(standing)) {
    return (await getProjectAccess(invite.projectId!, senderId))?.role === 'owner';
  }
  return true;
}

export async function createInvite(input: NewInvite): Promise<InviteRow> {
  const email = normalizeEmail(input.email);
  await assertInvitable(input, email);
  // Project owners bypass roles, so an owner invite never carries a role_id.
  const roleId = input.projectRole === 'member' ? input.roleId : null;
  // An expired invite still holds the one pending slot per address; it gives way to the
  // new one, so inviting again (or renewing) works without revoking it first.
  const since = await inviteValidSince();
  let row;
  try {
    [row] = await db.transaction(async (tx) => {
      if (since) {
        await tx
          .delete(teamInvite)
          .where(
            and(
              eq(teamInvite.teamId, input.teamId),
              input.projectId == null
                ? isNull(teamInvite.projectId)
                : eq(teamInvite.projectId, input.projectId),
              eq(teamInvite.email, email),
              eq(teamInvite.status, 'pending'),
              lt(teamInvite.createdAt, since),
            ),
          );
      }
      return tx
        .insert(teamInvite)
        .values({
          teamId: input.teamId,
          projectId: input.projectId,
          email,
          teamRole: input.teamRole,
          projectRole: input.projectRole,
          roleId,
          invitedByUserId: input.invitedByUserId,
        })
        .returning({ id: teamInvite.id });
    });
  } catch (err) {
    if (pgErrorCode(err) === '23505') {
      throw new HttpError(
        409,
        'A pending invite for this email already exists',
        'INVITE_ALREADY_PENDING',
      );
    }
    throw err;
  }
  return (await getInviteById(row.id))!;
}

export async function getInviteById(id: number): Promise<InviteRow | null> {
  const rows = await selectInvites().where(eq(teamInvite.id, id));
  return rows[0] ? toRow(rows[0], await inviteTtlDays()) : null;
}

// issuerId is the viewer when they may send invites here, null when they may only read
// them; the ranks of each invite are then checked against that standing.
async function toListed(rows: InviteSelection[], issuerId: string | null): Promise<ListedInvite[]> {
  const ttlDays = await inviteTtlDays();
  return Promise.all(
    rows.map(async (r) => {
      const row = toRow(r, ttlDays);
      const grant = { ...r, projectRole: r.role };
      const cannotBeAccepted =
        r.status === 'pending' && !(await mayGrantInviteRanks(grant, r.invitedByUserId));
      if (!cannotBeAccepted && issuerId && (await mayGrantInviteRanks(grant, issuerId))) {
        return { ...row, cannotBeAccepted };
      }
      return { ...row, token: null, cannotBeAccepted };
    }),
  );
}

export async function listProjectInvites(
  projectId: number,
  issuerId: string | null,
): Promise<ListedInvite[]> {
  const rows = await selectInvites()
    .where(eq(teamInvite.projectId, projectId))
    .orderBy(desc(teamInvite.createdAt));
  return toListed(rows, issuerId);
}

// Every invite of the team, including the ones that also name one of its projects:
// whoever runs the team sees who was invited anywhere in it.
export async function listTeamInvites(teamId: number, issuerId: string): Promise<ListedInvite[]> {
  const rows = await selectInvites()
    .where(eq(teamInvite.teamId, teamId))
    .orderBy(desc(teamInvite.createdAt));
  return toListed(rows, issuerId);
}

const INVITE_CANDIDATE_LIMIT = 8;
// The matches read to find them, since the invite policy may refuse some: a search whose
// first matches it mostly refuses suggests fewer.
const INVITE_CANDIDATE_SCAN = 40;

// The whole instance is searched: an invitee is not in the team yet. Only people the team
// would take an invite for are suggested.
export async function listInviteCandidates(teamId: number, search: string) {
  if (!(await getAuthSettings()).inviteSearch) {
    throw new HttpError(403, 'Searching people is turned off on this instance');
  }
  const pattern = likePattern(search);
  const matches = await db
    .select({ userId: user.id, name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(
      and(
        or(ilike(user.name, pattern), ilike(user.email, pattern)),
        notExists(
          db
            .select({ one: sql`1` })
            .from(teamMember)
            .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, user.id))),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(aiAgent)
            .where(eq(aiAgent.userId, user.id)),
        ),
      ),
    )
    .orderBy(asc(user.name), asc(user.email))
    .limit(INVITE_CANDIDATE_SCAN);
  const candidates: typeof matches = [];
  for (const match of matches) {
    if (candidates.length === INVITE_CANDIDATE_LIMIT) break;
    if (await isInviteEmailAllowed(teamId, match.email, true)) candidates.push(match);
  }
  return candidates;
}

// Removes an invite of the given project. Returns true when one existed. Used to
// revoke a pending invite or clean up a resolved one.
export async function deleteProjectInvite(projectId: number, id: number): Promise<boolean> {
  const deleted = await db
    .delete(teamInvite)
    .where(and(eq(teamInvite.projectId, projectId), eq(teamInvite.id, id)))
    .returning({ id: teamInvite.id });
  return deleted.length > 0;
}

export async function deleteTeamInvite(teamId: number, id: number): Promise<boolean> {
  const deleted = await db
    .delete(teamInvite)
    .where(and(eq(teamInvite.teamId, teamId), eq(teamInvite.id, id)))
    .returning({ id: teamInvite.id });
  return deleted.length > 0;
}

// The invite behind a link, with its team and project context, or null if the token
// is unknown.
export async function getInviteByToken(token: string): Promise<InviteView | null> {
  const rows = await db
    .select({
      token: teamInvite.token,
      teamId: team.id,
      teamName: team.name,
      teamImage: team.image,
      teamSlug: team.slug,
      workspaceSlug: workspace.slug,
      projectKey: project.key,
      projectName: project.name,
      email: teamInvite.email,
      teamRole: teamInvite.teamRole,
      role: teamInvite.projectRole,
      roleId: teamInvite.roleId,
      roleName: teamRole.name,
      status: teamInvite.status,
      createdAt: teamInvite.createdAt,
    })
    .from(teamInvite)
    .innerJoin(team, eq(team.id, teamInvite.teamId))
    .innerJoin(workspace, eq(workspace.id, team.workspaceId))
    .leftJoin(project, eq(project.id, teamInvite.projectId))
    .leftJoin(teamRole, eq(teamRole.id, teamInvite.roleId))
    .where(eq(teamInvite.token, token));
  const r = rows[0];
  if (!r) return null;
  const [account, locked] = await Promise.all([findAccount(r.email), isTeamLocked(r.teamId)]);
  const until = expiresAt(r.createdAt, r.status, await inviteTtlDays());
  return {
    token: r.token,
    teamName: r.teamName,
    teamImage: r.teamImage,
    teamRef: teamRef({ id: r.teamId, slug: r.teamSlug }),
    workspaceSlug: r.workspaceSlug,
    projectKey: r.projectKey,
    projectName: r.projectName,
    email: r.email,
    teamRole: r.teamRole as InviteTeamRole,
    role: r.role as MemberRole | null,
    roleId: r.roleId,
    roleName: r.roleName,
    status: r.status as InviteStatus,
    createdAt: iso(r.createdAt),
    expired: until != null && new Date(until) < new Date(),
    locked,
    hasAccount: account != null,
  };
}

// The stored fields an expired invite is renewed from: the same grant, under a new
// link and a fresh validity.
export async function getInviteGrant(id: number) {
  const [row] = await db
    .select({
      teamId: teamInvite.teamId,
      projectId: teamInvite.projectId,
      email: teamInvite.email,
      teamRole: teamInvite.teamRole,
      projectRole: teamInvite.projectRole,
      roleId: teamInvite.roleId,
      status: teamInvite.status,
      createdAt: teamInvite.createdAt,
      invitedByUserId: teamInvite.invitedByUserId,
    })
    .from(teamInvite)
    .where(eq(teamInvite.id, id));
  return row ?? null;
}

// A link is never handed out twice: renewing creates a new invite for the same grant,
// which replaces the expired one (see createInvite). A live invite is not renewed.
export async function renewInvite(
  grant: NonNullable<Awaited<ReturnType<typeof getInviteGrant>>>,
  invitedByUserId: string,
): Promise<InviteRow> {
  if (grant.status !== 'pending') throw new HttpError(409, 'This invite is no longer pending');
  const since = await inviteValidSince();
  if (!since || grant.createdAt >= since) {
    throw new HttpError(409, 'This invite has not expired');
  }
  return createInvite({
    teamId: grant.teamId,
    projectId: grant.projectId,
    email: grant.email,
    teamRole: grant.teamRole as InviteTeamRole,
    projectRole: grant.projectRole as MemberRole | null,
    roleId: grant.roleId,
    invitedByUserId,
  });
}

// The raw invite fields needed to act on it (accept/reject/match email).
export async function getInviteRowByToken(token: string) {
  const rows = await db
    .select({
      id: teamInvite.id,
      teamId: teamInvite.teamId,
      projectId: teamInvite.projectId,
      email: teamInvite.email,
      teamRole: teamInvite.teamRole,
      projectRole: teamInvite.projectRole,
      roleId: teamInvite.roleId,
      status: teamInvite.status,
      invitedByUserId: teamInvite.invitedByUserId,
      createdAt: teamInvite.createdAt,
    })
    .from(teamInvite)
    .where(eq(teamInvite.token, token));
  return rows[0] ?? null;
}

// Accepts a pending invite: joins the team, joins the project the invite names, and
// marks the invite accepted, in one transaction. The caller has already checked the
// invite is pending and the session email matches.
export async function acceptInvite(
  invite: {
    id: number;
    teamId: number;
    projectId: number | null;
    teamRole: string;
    projectRole: string | null;
    roleId: number | null;
  },
  userId: string,
): Promise<AcceptedInvite> {
  // The invitee can join the project between the invite and this accept — from its
  // member list, once they are in the team. Writing the invite's role over that
  // membership would put an owner back on a member role, past the last-owner check
  // the member routes make, so the link is refused instead. The invite stays pending
  // and can still be rejected.
  if (invite.projectId != null && (await getMembership(invite.projectId, userId))) {
    throw new HttpError(409, 'You are already a member of this project', 'ALREADY_PROJECT_MEMBER');
  }

  await assertTeamOpen(invite.teamId);
  await assertSeatFree(invite.teamId, userId);

  // A project owner bypasses roles. Read before the transaction: inside it, a pool query can
  // wait forever for a connection.
  const roleId =
    invite.projectRole === 'member' ? (invite.roleId ?? (await getDefaultRoleId())) : null;

  return db.transaction(async (tx) => {
    // Ending a team membership drops the project memberships under this lock. Without it,
    // the project row this accept writes can land after that drop and outlive the team row.
    await tx.select({ id: team.id }).from(team).where(eq(team.id, invite.teamId)).for('update');
    // An invite is refused for an address already in the team, so a conflict here is
    // someone who joined between the invite and this accept. setWhere rewrites only a
    // standing the invite outranks: an invite never lowers a rank.
    const outranked = OUTRANKED[invite.teamRole as TeamRole] ?? [];
    await tx
      .insert(teamMember)
      .values({ teamId: invite.teamId, userId, role: invite.teamRole })
      .onConflictDoUpdate({
        target: [teamMember.teamId, teamMember.userId],
        set: { role: invite.teamRole },
        setWhere: outranked.length > 0 ? inArray(teamMember.role, outranked) : sql`false`,
      });

    if (invite.projectId != null) {
      await tx
        .insert(projectMember)
        .values({
          projectId: invite.projectId,
          userId,
          role: invite.projectRole as MemberRole,
          roleId,
        })
        .onConflictDoUpdate({
          target: [projectMember.projectId, projectMember.userId],
          set: { role: invite.projectRole as MemberRole, roleId },
        });
    }

    await tx
      .update(teamInvite)
      .set({ status: 'accepted', acceptedByUserId: userId, respondedAt: new Date() })
      .where(eq(teamInvite.id, invite.id));

    const [joinedTeam] = await tx
      .select({ id: team.id, name: team.name, slug: team.slug, workspaceSlug: workspace.slug })
      .from(team)
      .innerJoin(workspace, eq(workspace.id, team.workspaceId))
      .where(eq(team.id, invite.teamId));
    const [joinedProject] = invite.projectId
      ? await tx
          .select({ key: project.key, name: project.name })
          .from(project)
          .where(eq(project.id, invite.projectId))
      : [];
    return {
      teamName: joinedTeam.name,
      teamRef: teamRef(joinedTeam),
      workspaceSlug: joinedTeam.workspaceSlug,
      projectKey: joinedProject?.key ?? null,
      projectName: joinedProject?.name ?? null,
      role: invite.projectRole as MemberRole | null,
    };
  });
}

export async function rejectInvite(inviteId: number): Promise<void> {
  await db
    .update(teamInvite)
    .set({ status: 'rejected', respondedAt: new Date() })
    .where(eq(teamInvite.id, inviteId));
}

// Accept checks a rank invite against its sender again, so one whose sender lost that
// standing answers 409 however often it is tried.
async function senderRefusedInviteIds(email: string): Promise<number[]> {
  const rows = await db
    .select({
      id: teamInvite.id,
      teamId: teamInvite.teamId,
      projectId: teamInvite.projectId,
      teamRole: teamInvite.teamRole,
      projectRole: teamInvite.projectRole,
      invitedByUserId: teamInvite.invitedByUserId,
    })
    .from(teamInvite)
    .where(
      and(
        eq(teamInvite.email, email),
        eq(teamInvite.status, 'pending'),
        or(ne(teamInvite.teamRole, 'member'), eq(teamInvite.projectRole, 'owner')),
      ),
    );
  const allowed = await Promise.all(
    rows.map((row) => mayGrantInviteRanks(row, row.invitedByUserId)),
  );
  return rows.filter((_, i) => !allowed[i]).map((row) => row.id);
}

// The invitations an email may still accept: pending, unexpired, into an open workspace,
// from a sender who may still grant them.
async function receivedInvitesWhere(email: string) {
  const normalized = normalizeEmail(email);
  const [since, locked, refused] = await Promise.all([
    inviteValidSince(),
    lockedWorkspaceIds(),
    senderRefusedInviteIds(normalized),
  ]);
  return and(
    eq(teamInvite.email, normalized),
    eq(teamInvite.status, 'pending'),
    since ? gte(teamInvite.createdAt, since) : undefined,
    // One into a locked workspace cannot be accepted until it opens again.
    locked.size > 0
      ? notInArray(
          teamInvite.teamId,
          db
            .select({ id: team.id })
            .from(team)
            .where(inArray(team.workspaceId, [...locked])),
        )
      : undefined,
    refused.length > 0 ? notInArray(teamInvite.id, refused) : undefined,
  );
}

// The workspaces an email holds an invitation to that it may still accept.
export async function invitedWorkspaceIds(email: string): Promise<number[]> {
  const rows = await db
    .selectDistinct({ id: team.workspaceId })
    .from(teamInvite)
    .innerJoin(team, eq(team.id, teamInvite.teamId))
    .where(await receivedInvitesWhere(email));
  return rows.map((row) => row.id);
}

export async function countReceivedInvites(email: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(teamInvite)
    .where(await receivedInvitesWhere(email));
  return row?.total ?? 0;
}

export async function listReceivedInvites(
  email: string,
  window: { limit: number; offset: number },
) {
  const [where, ttlDays] = await Promise.all([receivedInvitesWhere(email), inviteTtlDays()]);
  const [rows, counts] = await Promise.all([
    db
      .select({
        token: teamInvite.token,
        workspaceId: team.workspaceId,
        workspaceName: workspace.name,
        workspaceColor: workspace.color,
        workspaceImage: workspace.image,
        teamName: team.name,
        teamImage: team.image,
        projectKey: project.key,
        projectName: project.name,
        teamRole: teamInvite.teamRole,
        role: teamInvite.projectRole,
        roleName: teamRole.name,
        invitedByName: user.name,
        status: teamInvite.status,
        createdAt: teamInvite.createdAt,
      })
      .from(teamInvite)
      .innerJoin(team, eq(team.id, teamInvite.teamId))
      .leftJoin(workspace, eq(workspace.id, team.workspaceId))
      .leftJoin(project, eq(project.id, teamInvite.projectId))
      .leftJoin(teamRole, eq(teamRole.id, teamInvite.roleId))
      .leftJoin(user, eq(user.id, teamInvite.invitedByUserId))
      .where(where)
      .orderBy(desc(teamInvite.createdAt), desc(teamInvite.id))
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(teamInvite)
      .where(where),
  ]);
  const items = rows.map(({ status, createdAt, ...r }) => ({
    ...r,
    teamRole: r.teamRole as InviteTeamRole,
    role: r.role as MemberRole | null,
    createdAt: iso(createdAt),
    expiresAt: expiresAt(createdAt, status, ttlDays),
  }));
  return { items, total: counts[0]?.total ?? 0 };
}
