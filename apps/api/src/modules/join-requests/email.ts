import {
  db,
  getInstanceEmailConfig,
  notificationDelivery,
  project,
  team,
  user,
  workspaceJoinRequest,
} from '@repo/db';
import { composeEmail, isAccountDeactivated, savedLocales } from '@repo/auth';
import { DEFAULT_LOCALE, emailWords, hasEmailProvider, sendEmail } from '@repo/mailer';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { projectUrl, webTeamPath, webUrl } from '#modules/teams/ref';
import type { JoinRequest } from './service';

// The emails about a request to join a workspace. They go out through the instance's provider:
// a workspace has none of its own.

// Anyone who can register can ask, so past this many requests in an hour a workspace's
// responders get them in the inbox alone.
const HOURLY_EMAILS = 10;

// Writes to those who answer the request, each with a link to it in their inbox. The email names
// the person by the address: the name is any text a stranger typed. A request has no project, and
// the notification outbox belongs to one, so each email is sent at once, best effort, as a team
// invite is.
export async function sendJoinRequestEmails(
  request: JoinRequest,
  told: { id: number; userId: string }[],
): Promise<void> {
  const config = await getInstanceEmailConfig();
  if (!config || !hasEmailProvider(config)) return;
  const recent = await db.$count(
    workspaceJoinRequest,
    and(
      eq(workspaceJoinRequest.workspaceId, request.workspaceId),
      gt(workspaceJoinRequest.createdAt, sql`now() - interval '1 hour'`),
    ),
  );
  if (recent > HOURLY_EMAILS) return;
  const userIds = told.map((item) => item.userId);
  const [responders, locales] = await Promise.all([
    db
      .select({ id: user.id, email: user.email, active: user.active })
      .from(user)
      .where(inArray(user.id, userIds)),
    savedLocales(userIds),
  ]);
  for (const responder of responders) {
    if (isAccountDeactivated(responder)) continue;
    const notificationId = told.find((item) => item.userId === responder.id)!.id;
    const email = await composeEmail(
      'joinRequested',
      locales.get(responder.id) ?? DEFAULT_LOCALE,
      { requester: request.requester.email, workspace: request.workspaceName },
      webUrl(`/${request.workspaceSlug}/-/inbox?notification=${notificationId}`),
    );
    const result = await sendEmail(config, { to: responder.email, ...email });
    if (!result.ok) console.error('[join-requests] request email failed:', result.error);
  }
}

// Tells the person they are in, with a link to the project.
export async function enqueueJoinAcceptedEmail(request: JoinRequest): Promise<void> {
  const config = await getInstanceEmailConfig();
  if (!config || !hasEmailProvider(config)) return;
  const [row] = await db
    .select({
      active: user.active,
      projectId: project.id,
      projectKey: project.key,
      projectName: project.name,
      teamId: team.id,
      teamSlug: team.slug,
    })
    .from(workspaceJoinRequest)
    .innerJoin(user, eq(user.id, workspaceJoinRequest.userId))
    .innerJoin(project, eq(project.id, workspaceJoinRequest.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(workspaceJoinRequest.id, request.id));
  if (!row || isAccountDeactivated(row)) return;

  const locales = await savedLocales([request.requester.id]);
  const locale = locales.get(request.requester.id) ?? DEFAULT_LOCALE;
  const words = emailWords(locale);
  const url = projectUrl(
    webTeamPath({ id: row.teamId, slug: row.teamSlug, workspaceSlug: request.workspaceSlug }),
    row.projectKey,
  );
  const email = await composeEmail(
    'joinAccepted',
    locale,
    {
      actor: request.respondedByName ?? words.someone,
      workspace: request.workspaceName,
      project: row.projectName,
      role: request.roleName ?? words.member,
    },
    url,
  );
  await db.insert(notificationDelivery).values({
    projectId: row.projectId,
    channel: 'email',
    recipient: request.requester.email,
    payload: { ...email, url, emailSource: 'instance' },
  });
}
