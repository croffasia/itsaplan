import { aiAgent, db, documentWatcher, projectDocument, user, userPreference } from '@repo/db';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { mentionReach } from '#modules/mentions/service';

// Who follows the comments of a Docs page, by the rules of issue watchers
// (issues/watchers.ts): writing a comment, being mentioned in one, or owning the page when a
// comment comes subscribes a person. Unsubscribing keeps the row with subscribed = false,
// and the rules insert and never update, so it sticks.

// The people among userIds who may read the page, as a mention in its text would reach them.
export async function documentReaders(documentId: number, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const [page] = await db
    .select({ projectId: projectDocument.projectId })
    .from(projectDocument)
    .where(eq(projectDocument.id, documentId));
  if (!page) return [];
  const reach = await mentionReach(
    page.projectId,
    null,
    { on: 'document', documentId, place: 'text' },
    { memberIds: userIds, agentUserIds: [] },
  );
  return reach.memberIds;
}

// Subscribes the people among userIds who read the page, are not agents and keep
// auto-subscribe on.
export async function autoWatchDocument(
  documentId: number,
  userIds: (string | null | undefined)[],
): Promise<void> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;
  const rows = await db
    .select({ userId: user.id })
    .from(user)
    .leftJoin(userPreference, eq(userPreference.userId, user.id))
    .leftJoin(aiAgent, eq(aiAgent.userId, user.id))
    .where(
      and(
        inArray(user.id, ids),
        isNull(aiAgent.id),
        or(isNull(userPreference.autoWatch), eq(userPreference.autoWatch, true)),
      ),
    );
  const eligible = await documentReaders(
    documentId,
    rows.map((row) => row.userId),
  );
  if (eligible.length === 0) return;
  await db
    .insert(documentWatcher)
    .values(eligible.map((userId) => ({ documentId, userId })))
    .onConflictDoNothing();
}

// The subscribed watchers who may still read the page.
export async function documentWatcherIds(documentId: number): Promise<string[]> {
  const rows = await db
    .select({ userId: documentWatcher.userId })
    .from(documentWatcher)
    .where(and(eq(documentWatcher.documentId, documentId), eq(documentWatcher.subscribed, true)));
  return documentReaders(
    documentId,
    rows.map((row) => row.userId),
  );
}

export async function setDocumentWatching(
  documentId: number,
  userId: string,
  subscribed: boolean,
): Promise<void> {
  await db
    .insert(documentWatcher)
    .values({ documentId, userId, subscribed })
    .onConflictDoUpdate({
      target: [documentWatcher.documentId, documentWatcher.userId],
      set: { subscribed },
    });
}
