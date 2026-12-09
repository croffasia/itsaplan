import { Elysia } from 'elysia';
import { assertPermission, requireUser } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { editionOn } from '#shared/edition';
import { entityGuard, guards } from '#shared/guards';
import { HttpError } from '#shared/lib';
import { errors } from '#shared/responses';
import { getIssueProjectId } from '#modules/issues/service';
import { issueParams } from '#modules/issues/model';
import { ThreadSummaryResponse } from './model';
import { summarizeThread } from './service';

// The edition's AI summary of an issue's comment thread. It reads the issue and asks an
// agent's model, so it needs both rights the chat with an agent needs.
export const issueSummaryRoutes = new Elysia({
  name: 'issue-summary',
  detail: { tags: ['Issues'] },
})
  .use(authContext)
  .use(guards)
  .macro({
    summaryIssue: entityGuard('work_items', 'Issue not found', (p) =>
      getIssueProjectId(Number(p.issueId)),
    ),
  })
  .post(
    '/issues/:issueId/thread-summary',
    async ({ params, projectId, user }) => {
      if (!editionOn()) throw new HttpError(404, 'Not found');
      const caller = requireUser(user);
      await assertPermission(projectId, caller, 'ai_agents', 'read');
      return summarizeThread(params.issueId, projectId, caller.id);
    },
    {
      params: issueParams,
      summaryIssue: 'read',
      response: { 200: ThreadSummaryResponse, ...errors(400, 401, 403, 404, 409, 502) },
      detail: {
        summary: 'Summarise the comment thread',
        description:
          "An internal agent's model sums up the issue's comments: the decision so far, the " +
          'open questions and who is waiting on whom. Nothing is saved.',
      },
    },
  );
