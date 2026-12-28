import { and, eq, exists, isNull, or, type SQL } from 'drizzle-orm';
import { agentRun, db, projectDocument } from '@repo/db';
import { documentVisibleTo } from '#modules/documents/access';

// Which of a project's runs someone who reads its runs sees: the task and the answer of a run hold
// what it is about. An extension of the api adds its own condition on the `agent_run` row, for the
// runs it queues on objects of its own, and lets every other run through.
type RunVisibility = (viewerId: string) => Promise<SQL>;

let extensionRuns: RunVisibility | undefined;

export function setRunVisibility(next?: RunVisibility): void {
  extensionRuns = next;
}

// A run started in a document reads as missing once the document moved to another project or
// is private from the viewer, as the run of an issue that moved to another project does.
function documentVisible(viewerId: string) {
  return or(
    isNull(agentRun.documentId),
    exists(
      db
        .select({ id: projectDocument.id })
        .from(projectDocument)
        .where(
          and(
            eq(projectDocument.id, agentRun.documentId),
            eq(projectDocument.projectId, agentRun.projectId),
            documentVisibleTo(viewerId),
          ),
        ),
    ),
  );
}

export async function runVisibleTo(viewerId: string): Promise<SQL> {
  return and(documentVisible(viewerId), await extensionRuns?.(viewerId))!;
}
