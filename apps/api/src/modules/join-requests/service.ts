import {
  aiAgent,
  db,
  type DbExecutor,
  notification,
  project,
  projectMember,
  team,
  teamMember,
  teamRole,
  user,
  workspace,
  workspaceJoinRequest,
  workspaceManager,
} from '@repo/db';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  notInArray,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getAuthSettings, personalWorkspacesOn } from '@repo/auth';
import { HttpError, iso, likePattern } from '#shared/lib';
import { answersJoinRequestsOf, joinRequestResponders } from '#shared/join-request-responders';
import { assertTeamOpen, assertWorkspaceOpen, lockedWorkspaceIds } from '#shared/workspace-locks';
import { invitedWorkspaceIds } from '#modules/invites/service';
import { getMembership } from '#modules/members/service';
import { notifyJoinRequest } from '#modules/notifications/service';
import { getMemberRole } from '#modules/roles/service';
import { assertSeatFree, teamSeatLimit } from '#modules/teams/service';
import { enqueueJoinAcceptedEmail, sendJoinRequestEmails } from './email';

// Requests to join a workspace. A person outside a workspace finds it by name and asks; those who
// answer the workspace's requests (joinRequestResponders) answer in the inbox, and accepting puts
// the person into a project of it. A new request and an accepted one are told by email as well.

type JoinRequestStatus = 'pending' | 'accepted' | 'declined';

export interface Requester {
  id: string;
  email: string;
  emailVerified: boolean;
}

// The workspaces the start page suggests without a search, and the matches a search returns.
const SUGGESTED = 3;
const MATCHES = 10;

// Workspaces are listed only where they are not everyone's own: there they belong to different
// people. A person asks once the instance lets their address be used: at once, or after
// confirming it where confirmation is required. An agent's account joins only through its team.
async function assertMayAsk(requester: Requester): Promise<void> {
  if (await personalWorkspacesOn()) {
    throw new HttpError(403, 'Requests to join are off on this instance');
  }
  if (await db.$count(aiAgent, eq(aiAgent.userId, requester.id))) {
    throw new HttpError(403, 'An AI agent cannot ask to join a workspace');
  }
  if (!requester.emailVerified && (await getAuthSettings()).requireEmailVerification) {
    throw new HttpError(403, 'Confirm your email before asking to join a workspace');
  }
}

// The workspaces a person may ask to join: open, with an owner to answer, and none they are in
// already. One their confirmed address holds an invitation to is joined through the invitation.
async function joinable(requester: Requester) {
  const [locked, invited] = await Promise.all([
    lockedWorkspaceIds(),
    requester.emailVerified ? invitedWorkspaceIds(requester.email) : [],
  ]);
  return and(
    notInArray(workspace.id, [...locked, ...invited]),
    exists(
      db
        .select({ one: sql`1` })
        .from(workspaceManager)
        .where(
          and(eq(workspaceManager.workspaceId, workspace.id), eq(workspaceManager.role, 'owner')),
        ),
    ),
    notExists(
      db
        .select({ one: sql`1` })
        .from(workspaceManager)
        .where(
          and(
            eq(workspaceManager.workspaceId, workspace.id),
            eq(workspaceManager.userId, requester.id),
          ),
        ),
    ),
    notExists(
      db
        .select({ one: sql`1` })
        .from(teamMember)
        .innerJoin(team, eq(team.id, teamMember.teamId))
        .where(and(eq(team.workspaceId, workspace.id), eq(teamMember.userId, requester.id))),
    ),
  )!;
}

// The people in a workspace's teams, the way seats count them.
const people = sql<number>`(
  select count(distinct ${teamMember.userId}) from ${teamMember}
  join ${team} on ${team.id} = ${teamMember.teamId}
  where ${team.workspaceId} = ${workspace.id} and ${teamMember.role} <> 'agent'
)`;

// A declined request still reads as asked, so a person cannot ask again and again.
function selectWithRequest(requesterId: string) {
  return db
    .select({
      id: workspace.id,
      name: workspace.name,
      color: workspace.color,
      image: workspace.image,
      requestId: workspaceJoinRequest.id,
    })
    .from(workspace)
    .leftJoin(
      workspaceJoinRequest,
      and(
        eq(workspaceJoinRequest.workspaceId, workspace.id),
        eq(workspaceJoinRequest.userId, requesterId),
        inArray(workspaceJoinRequest.status, ['pending', 'declined']),
      ),
    );
}

// Without a search: the workspaces the person asked to join, then the ones with the most people.
// A search matches the name. total counts every workspace the person may ask to join.
export async function listJoinableWorkspaces(requester: Requester, search?: string) {
  await assertMayAsk(requester);
  const where = await joinable(requester);
  const order = [desc(people), asc(workspace.name), asc(workspace.id)];
  const term = search?.trim();
  const [rows, counted] = await Promise.all([
    term
      ? selectWithRequest(requester.id)
          .where(and(where, ilike(workspace.name, likePattern(term))))
          .orderBy(...order)
          .limit(MATCHES)
      : Promise.all([
          selectWithRequest(requester.id)
            .where(and(where, isNotNull(workspaceJoinRequest.id)))
            .orderBy(asc(workspace.name), asc(workspace.id)),
          selectWithRequest(requester.id)
            .where(and(where, isNull(workspaceJoinRequest.id)))
            .orderBy(...order)
            .limit(SUGGESTED),
        ]).then((parts) => parts.flat()),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(workspace)
      .where(where),
  ]);
  return {
    items: rows.map(({ requestId, ...row }) => ({ ...row, requested: requestId !== null })),
    total: counted[0]?.total ?? 0,
  };
}

// Asks to join each workspace and tells those who answer its requests. A workspace already asked
// stays as it is; one the person was let into and has left since takes the request again.
// Returns the requests filed, so a workspace already asked is not among them.
export async function createJoinRequests(
  requester: Requester,
  workspaceIds: number[],
): Promise<{ id: number; workspaceId: number }[]> {
  await assertMayAsk(requester);
  const ids = [...new Set(workspaceIds)];
  const targets = await db
    .select({ id: workspace.id })
    .from(workspace)
    .where(and(inArray(workspace.id, ids), await joinable(requester)));
  if (targets.length !== ids.length) {
    throw new HttpError(409, 'You cannot ask to join one of these workspaces');
  }
  const asked = await db
    .insert(workspaceJoinRequest)
    .values(targets.map((target) => ({ workspaceId: target.id, userId: requester.id })))
    .onConflictDoUpdate({
      target: [workspaceJoinRequest.workspaceId, workspaceJoinRequest.userId],
      set: {
        status: 'pending',
        projectId: null,
        roleId: null,
        respondedByUserId: null,
        respondedAt: null,
        createdAt: sql`now()`,
      },
      setWhere: eq(workspaceJoinRequest.status, 'accepted'),
    })
    .returning({ id: workspaceJoinRequest.id, workspaceId: workspaceJoinRequest.workspaceId });
  // A request filed again replaces the card about its earlier answer.
  if (asked.length > 0) {
    await db.delete(notification).where(
      inArray(
        notification.joinRequestId,
        asked.map((request) => request.id),
      ),
    );
  }
  for (const request of asked) {
    const told = await notifyJoinRequest({
      workspaceId: request.workspaceId,
      joinRequestId: request.id,
      recipientIds: await joinRequestResponders(request.workspaceId),
      requesterId: requester.id,
    });
    // Not awaited: a mail server that does not answer would hold the person on the start page.
    void getJoinRequest(request.id)
      .then((filed) => sendJoinRequestEmails(filed, told))
      .catch((err: unknown) => console.error('[join-requests] request email failed:', err));
  }
  return asked;
}

// Tells those who answer a workspace's requests about the pending ones they were not told about,
// after the setting, the managers or the owner changed. In the inbox alone: an email for each
// would reach them all at once.
export async function notifyPendingJoinRequests(workspaceId: number): Promise<void> {
  const responders = await joinRequestResponders(workspaceId);
  if (responders.length === 0) return;
  const pending = await db
    .select({ id: workspaceJoinRequest.id, requesterId: workspaceJoinRequest.userId })
    .from(workspaceJoinRequest)
    .where(
      and(
        eq(workspaceJoinRequest.workspaceId, workspaceId),
        eq(workspaceJoinRequest.status, 'pending'),
      ),
    );
  for (const request of pending) {
    const told = await db
      .select({ userId: notification.userId })
      .from(notification)
      .where(eq(notification.joinRequestId, request.id));
    const toldIds = new Set(told.map((row) => row.userId));
    await notifyJoinRequest({
      workspaceId,
      joinRequestId: request.id,
      recipientIds: responders.filter((id) => !toldIds.has(id)),
      requesterId: request.requesterId,
    });
  }
}

// Whether the request exists and the user answers the requests to its workspace. A person who
// manages the workspace by now still never answers their own request. Throws while that
// workspace is locked.
export async function mayAnswerJoinRequest(id: number, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ workspaceId: workspaceJoinRequest.workspaceId })
    .from(workspaceJoinRequest)
    .where(
      and(
        eq(workspaceJoinRequest.id, id),
        ne(workspaceJoinRequest.userId, userId),
        answersJoinRequestsOf(workspaceJoinRequest.workspaceId, userId),
      ),
    );
  if (!row) return false;
  await assertWorkspaceOpen(row.workspaceId);
  return true;
}

const responder = alias(user, 'responder');

export async function getJoinRequest(id: number) {
  const [row] = await db
    .select({
      id: workspaceJoinRequest.id,
      status: workspaceJoinRequest.status,
      createdAt: workspaceJoinRequest.createdAt,
      respondedAt: workspaceJoinRequest.respondedAt,
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      requesterId: user.id,
      requesterName: user.name,
      requesterEmail: user.email,
      requesterImage: user.image,
      requesterEmailVerified: user.emailVerified,
      requesterCreatedAt: user.createdAt,
      respondedByName: responder.name,
      respondedByImage: responder.image,
      projectId: project.id,
      projectKey: project.key,
      projectName: project.name,
      roleName: teamRole.name,
    })
    .from(workspaceJoinRequest)
    .innerJoin(workspace, eq(workspace.id, workspaceJoinRequest.workspaceId))
    .innerJoin(user, eq(user.id, workspaceJoinRequest.userId))
    .leftJoin(responder, eq(responder.id, workspaceJoinRequest.respondedByUserId))
    .leftJoin(project, eq(project.id, workspaceJoinRequest.projectId))
    .leftJoin(teamRole, eq(teamRole.id, workspaceJoinRequest.roleId))
    .where(eq(workspaceJoinRequest.id, id));
  if (!row) throw new HttpError(404, 'Request not found');
  return {
    id: row.id,
    status: row.status as JoinRequestStatus,
    createdAt: iso(row.createdAt),
    respondedAt: row.respondedAt ? iso(row.respondedAt) : null,
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    workspaceSlug: row.workspaceSlug,
    requester: {
      id: row.requesterId,
      name: row.requesterName,
      email: row.requesterEmail,
      image: row.requesterImage,
      emailVerified: row.requesterEmailVerified,
      createdAt: iso(row.requesterCreatedAt),
    },
    respondedByName: row.respondedByName,
    respondedByImage: row.respondedByImage,
    project:
      row.projectId !== null
        ? { id: row.projectId, key: row.projectKey!, name: row.projectName! }
        : null,
    roleName: row.roleName,
  };
}

export type JoinRequest = Awaited<ReturnType<typeof getJoinRequest>>;

const ANSWERED = 'This request has already been answered';

// Puts a person into a team on teamRole, keeping a rank they already hold there, and into one of
// its projects on a role.
export async function joinTeamAndProject(
  tx: DbExecutor,
  input: {
    userId: string;
    teamId: number;
    teamRole: 'member' | 'manager';
    project: { id: number; roleId: number } | null;
  },
): Promise<void> {
  // Ending a team membership drops the project memberships under this lock. Without it, the
  // project row written here can land after that drop and outlive the team row.
  await tx.select({ id: team.id }).from(team).where(eq(team.id, input.teamId)).for('update');
  await tx
    .insert(teamMember)
    .values({ teamId: input.teamId, userId: input.userId, role: input.teamRole })
    .onConflictDoNothing();
  if (!input.project) return;
  await tx
    .insert(projectMember)
    .values({
      projectId: input.project.id,
      userId: input.userId,
      role: 'member',
      roleId: input.project.roleId,
    })
    .onConflictDoNothing();
}

// Puts the person into a project of the workspace on the given role, or the default one, and into
// the project's team as a member.
export async function acceptJoinRequest(
  id: number,
  responderId: string,
  input: { projectId: number; roleId?: number },
) {
  const [request] = await db
    .select({
      userId: workspaceJoinRequest.userId,
      workspaceId: workspaceJoinRequest.workspaceId,
      status: workspaceJoinRequest.status,
    })
    .from(workspaceJoinRequest)
    .where(eq(workspaceJoinRequest.id, id));
  if (!request) throw new HttpError(404, 'Request not found');
  if (request.status !== 'pending') throw new HttpError(409, ANSWERED);
  const [target] = await db
    .select({
      teamId: project.teamId,
      workspaceId: team.workspaceId,
      archivedAt: project.archivedAt,
    })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, input.projectId));
  if (!target || target.workspaceId !== request.workspaceId || target.archivedAt) {
    throw new HttpError(400, 'Pick an open project of this workspace');
  }
  const role = await getMemberRole(target.teamId, input.roleId);
  if (!role) throw new HttpError(400, "The project's team has no such role");
  if (await getMembership(input.projectId, request.userId)) {
    throw new HttpError(409, 'This person is already in the project', 'ALREADY_PROJECT_MEMBER');
  }
  await assertTeamOpen(target.teamId);
  const maxSeats = await teamSeatLimit(target.teamId);

  await db.transaction(async (tx) => {
    await assertSeatFree(tx, target.teamId, request.userId, maxSeats);
    // The join goes first so its foreign key lock on the project comes before this request's
    // row lock, the order a project delete takes them in.
    await joinTeamAndProject(tx, {
      userId: request.userId,
      teamId: target.teamId,
      teamRole: 'member',
      project: { id: input.projectId, roleId: role.id },
    });
    const answered = await tx
      .update(workspaceJoinRequest)
      .set({
        status: 'accepted',
        projectId: input.projectId,
        roleId: role.id,
        respondedByUserId: responderId,
        respondedAt: new Date(),
      })
      .where(and(eq(workspaceJoinRequest.id, id), eq(workspaceJoinRequest.status, 'pending')))
      .returning({ id: workspaceJoinRequest.id });
    if (answered.length === 0) throw new HttpError(409, ANSWERED);
  });
  const accepted = await getJoinRequest(id);
  try {
    await enqueueJoinAcceptedEmail(accepted);
  } catch (err) {
    console.error('[join-requests] accepted email failed:', err);
  }
  return accepted;
}

export async function declineJoinRequest(id: number, responderId: string) {
  const answered = await db
    .update(workspaceJoinRequest)
    .set({ status: 'declined', respondedByUserId: responderId, respondedAt: new Date() })
    .where(and(eq(workspaceJoinRequest.id, id), eq(workspaceJoinRequest.status, 'pending')))
    .returning({ id: workspaceJoinRequest.id });
  if (answered.length === 0) throw new HttpError(409, ANSWERED);
  return getJoinRequest(id);
}

// Takes a decline back: the request waits for an answer again.
export async function reopenJoinRequest(id: number) {
  const reopened = await db
    .update(workspaceJoinRequest)
    .set({ status: 'pending', respondedByUserId: null, respondedAt: null })
    .where(and(eq(workspaceJoinRequest.id, id), eq(workspaceJoinRequest.status, 'declined')))
    .returning({ id: workspaceJoinRequest.id });
  if (reopened.length === 0) throw new HttpError(409, 'Only a declined request can be reopened');
  return getJoinRequest(id);
}
