import { and, eq, exists, inArray, isNull, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { agentRun, db, projectDocument } from '@repo/db';
import { documentVisibleTo } from '#modules/documents/access';
import { internalCommentProjects, isOpenOnlyWork } from '#modules/issues/internal-comments';
import { currentWork } from './run-initiator';

// Which of a project's runs someone who reads its runs sees: the task and the answer of a run hold
// what it is about. An extension of the api adds its own condition on the `agent_run` row, for the
// runs it queues on objects of its own, and lets every other run through.
type RunVisibility = (viewerId: string) => Promise<SQL>;

let extensionRuns: RunVisibility | undefined;

export function setRunVisibility(next?: RunVisibility): void {
  extensionRuns = next;
}

// A run started in a document reads as missing once the document is private from the viewer,
// and, unless `keepMoved`, once it moved to another project, as the run of a moved issue does.
function documentVisible(viewerId: string, keepMoved: boolean) {
  return or(
    isNull(agentRun.documentId),
    exists(
      db
        .select({ id: projectDocument.id })
        .from(projectDocument)
        .where(
          and(
            eq(projectDocument.id, agentRun.documentId),
            keepMoved ? undefined : eq(projectDocument.projectId, agentRun.projectId),
            documentVisibleTo(viewerId),
          ),
        ),
    ),
  );
}

// A run of an internal comment is only for those who read them. The answer of any other run can
// quote one its agent read, so an agent working for someone who reads none sees only the runs whose
// agents read none either: those for that person and those steered from outside the team. The
// columns are `agent_run`'s or those of an extension's own runs.
export async function internalVisibleTo(
  viewerId: string,
  run: Record<'internal' | 'openOnly' | 'requestedBy' | 'projectId', PgColumn>,
): Promise<SQL | undefined> {
  if (await isOpenOnlyWork()) return eq(run.openOnly, true);
  const initiator = currentWork()?.initiator;
  const isUnquoting = initiator
    ? or(
        eq(run.openOnly, true),
        eq(run.requestedBy, initiator),
        inArray(run.projectId, await internalCommentProjects(initiator)),
      )
    : undefined;
  return or(
    and(eq(run.internal, false), isUnquoting),
    inArray(run.projectId, await internalCommentProjects(viewerId)),
  );
}

async function runVisibility(viewerId: string, keepMoved: boolean): Promise<SQL> {
  return and(
    documentVisible(viewerId, keepMoved),
    await internalVisibleTo(viewerId, {
      internal: agentRun.internal,
      openOnly: agentRun.openOnly,
      requestedBy: agentRun.requestedByUserId,
      projectId: agentRun.projectId,
    }),
    await extensionRuns?.(viewerId),
  )!;
}

export async function runVisibleTo(viewerId: string): Promise<SQL> {
  return runVisibility(viewerId, false);
}

// The agent's run history keeps the runs of a moved page, as it keeps those of a moved issue:
// it is bounded by the project each run ran in, so the new project does not see them.
export async function historyRunVisibleTo(viewerId: string): Promise<SQL> {
  return runVisibility(viewerId, true);
}
