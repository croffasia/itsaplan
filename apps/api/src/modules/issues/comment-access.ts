import { type DbExecutor, issue, issueActivity } from '@repo/db';
import { eq } from 'drizzle-orm';
import { HttpError } from '#shared/lib';

// A move must not change the project between checking the comment permission and writing.
export async function lockCommentIssue(
  tx: DbExecutor,
  target: number | { commentId: number },
  projectId?: number,
) {
  const issueId =
    typeof target === 'number'
      ? target
      : tx
          .select({ id: issueActivity.issueId })
          .from(issueActivity)
          .where(eq(issueActivity.id, target.commentId));
  const [row] = await tx
    .select({ projectId: issue.projectId })
    .from(issue)
    .where(eq(issue.id, issueId))
    .for('share');
  if (!row || (projectId != null && row.projectId !== projectId))
    throw new HttpError(404, 'Issue not found');
  return row.projectId;
}
