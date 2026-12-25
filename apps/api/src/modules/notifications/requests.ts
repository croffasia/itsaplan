import { db, user } from '@repo/db';
import { eq } from 'drizzle-orm';
import type { Locale } from '@repo/mailer';
import { enqueueRequest } from './outbound';
import type { CoreRequestEvent } from './request-events';

export interface RequestNotice {
  // What turns it on in the notification settings.
  event: CoreRequestEvent | (string & {});
  // The email template that says it. The messengers and the push say what its notice does.
  template: string;
  // Who is told.
  userId: string;
  // The project it is of, or the team of one about no project.
  of: { projectId: number } | { teamId: number };
  // The variables of the template beside {actor} and {project}.
  vars: (locale: Locale) => Record<string, string>;
  // Where it opens, from the addresses of its workspace and of its project.
  url: (at: { workspace: string; project: string }) => string;
  // Names the request, so a push about it replaces the one before.
  tag: string;
  actorUserId: string | null;
  // Who did it, when they have no account.
  actorName?: string | null;
}

// Tells a person of a request that waits for them, by the channels they turned on for the event.
// Requests lists every request, so nothing is put in the Inbox. Nobody is told of what they did
// themselves. What happened to the request is done either way, so a failure is logged.
export async function notifyRequest(notice: RequestNotice): Promise<void> {
  const { userId, actorUserId, actorName = null } = notice;
  if (userId === actorUserId) return;
  try {
    const [actor] = actorUserId
      ? await db.select({ name: user.name }).from(user).where(eq(user.id, actorUserId))
      : [];
    await enqueueRequest(notice, actor?.name ?? actorName);
  } catch (error) {
    console.error('[notifications] outbound enqueue failed:', error);
  }
}
