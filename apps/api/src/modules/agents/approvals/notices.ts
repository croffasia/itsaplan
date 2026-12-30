import { agentApproval, aiAgent, db, user } from '@repo/db';
import { emailPhrase, type Locale } from '@repo/mailer';
import { eq } from 'drizzle-orm';
import { checkPermission } from '#shared/access';
import { excerptOf, quoteOf } from '#modules/notifications/messages';
import type { CoreRequestEvent } from '#modules/notifications/request-events';
import { notifyRequest } from '#modules/notifications/requests';
import { isOnWorkItems, mayBeAssigned } from './access';
import type { ApprovalSubject } from './subjects';

const NAMED = 2;
const NAME_MAX = 120;

// "Delete an issue - MKT-7 Old banner", with the first objects named when there are several.
function titleOf(title: string, subject: ApprovalSubject | null, locale: Locale): string {
  if (!subject) return title;
  const shown = subject.cards.slice(0, NAMED);
  const names = shown
    .map(({ key, name }) => excerptOf([key, name].filter(Boolean).join(' '), NAME_MAX))
    .join(', ');
  if (!names) return title;
  const count = subject.total - shown.length;
  const objects = count > 0 ? emailPhrase('more', locale, { names, count: String(count) }) : names;
  return `${title} - ${objects}`;
}

export interface ApprovalNotice {
  template: string;
  // The variables of the template beside {actor}, {agent}, {title}, {comment} and {project}.
  vars?: Record<string, string>;
}

// Tells a person what happened to a request, while it is still open to them. What happened is
// done either way, so a failure is logged.
export async function tellOf(
  id: number,
  userId: string | null,
  event: CoreRequestEvent,
  { template, vars }: ApprovalNotice,
  actorUserId: string | null,
): Promise<void> {
  if (!userId || userId === actorUserId) return;
  try {
    const [row] = await db
      .select({ request: agentApproval, agentName: user.name })
      .from(agentApproval)
      .innerJoin(aiAgent, eq(aiAgent.id, agentApproval.agentId))
      .innerJoin(user, eq(user.id, aiAgent.userId))
      .where(eq(agentApproval.id, id));
    if (!row) return;
    const { teamId, projectId, title, comment, internal } = row.request;
    if (!(await mayBeAssigned(userId, teamId, projectId, isOnWorkItems(row.request)))) return;
    // readsInternalComments would also ask whom the agent acting now works for.
    const isTold =
      !internal ||
      (projectId != null &&
        (await checkPermission(projectId, { id: userId }, 'internal_comments', 'read')));
    const subject = isTold ? (row.request.subject as ApprovalSubject | null) : null;
    await notifyRequest({
      event,
      template,
      userId,
      of: projectId === null ? { teamId } : { projectId },
      vars: (locale) => ({
        agent: row.agentName,
        title: titleOf(title, subject, locale),
        comment: quoteOf(comment),
        ...vars,
      }),
      // The person a request was with may not be able to open it now.
      url: ({ workspace }) =>
        `${workspace}/-/requests${template === 'approvalPassedOn' ? '' : `?approval=${id}`}`,
      tag: `approval-${id}`,
      actorUserId,
    });
  } catch (error) {
    console.error('[approvals] a notification of a request failed:', error);
  }
}
