import { agentApproval, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import type { CoreRequestEvent } from '#modules/notifications/request-events';
import { notifyRequest } from '#modules/notifications/requests';
import { mayBeAssigned } from './access';
import type { ApprovalSubject } from './subjects';

// "Delete an issue: MKT-7 Old banner", or the action alone when it is about several objects.
function titleOf(title: string, subject: ApprovalSubject | null): string {
  if (subject?.total !== 1) return title;
  const [{ key, name }] = subject.cards;
  return `${title}: ${[key, name].filter(Boolean).join(' ')}`;
}

// Tells the one a request waits for what happened to it, while they still reach its project.
export async function tellAssignee(
  id: number,
  event: CoreRequestEvent,
  actorUserId: string,
): Promise<void> {
  const [row] = await db.select().from(agentApproval).where(eq(agentApproval.id, id));
  if (!row?.assigneeUserId) return;
  const { teamId, projectId, assigneeUserId } = row;
  if (!(await mayBeAssigned(assigneeUserId, teamId, projectId))) return;
  await notifyRequest({
    event,
    userId: assigneeUserId,
    of: projectId === null ? { teamId } : { projectId },
    title: titleOf(row.title, row.subject as ApprovalSubject | null),
    url: ({ workspace }) => `${workspace}/-/requests?approval=${id}`,
    tag: `approval-${id}`,
    actorUserId,
  });
}
