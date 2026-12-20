import { db, documentVisit, projectDocumentRevision, user } from '@repo/db';
import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { iso } from '#shared/lib';
import { documentJsonOf } from './markdown';
import { selectDocument } from './service';
import type { DocumentSpace } from './space';

// What changed on a page between two of its versions, read from its version history, and what
// others changed on it since a person last had it open. A version is read as the newest saved
// one at or before it: consecutive edits of one person share one saved version.

export interface DocumentVersion {
  version: number;
  title: string;
  contentJson: Record<string, unknown>;
  createdAt: string;
}

interface Person {
  id: string;
  name: string;
  image: string | null;
}

// The versions the viewer may read: a private page's past is its owner's.
export const readableVersions = (documentId: number, userId: string) =>
  and(
    eq(projectDocumentRevision.documentId, documentId),
    or(
      eq(projectDocumentRevision.isPrivate, false),
      eq(projectDocumentRevision.ownerUserId, userId),
    ),
  );

const versionColumns = {
  version: projectDocumentRevision.version,
  title: projectDocumentRevision.title,
  content: projectDocumentRevision.content,
  contentJson: projectDocumentRevision.contentJson,
  createdAt: projectDocumentRevision.createdAt,
};

async function versionAt(documentId: number, userId: string, version: number | null) {
  const [found] = await db
    .select(versionColumns)
    .from(projectDocumentRevision)
    .where(
      and(
        readableVersions(documentId, userId),
        version === null ? undefined : lte(projectDocumentRevision.version, version),
      ),
    )
    .orderBy(desc(projectDocumentRevision.version))
    .limit(1);
  return found ?? null;
}

const versionOf = (row: NonNullable<Awaited<ReturnType<typeof versionAt>>>): DocumentVersion => ({
  version: row.version,
  title: row.title,
  // A page written as Markdown has no editor JSON in the versions it saved then.
  contentJson: row.contentJson ?? documentJsonOf(row.content),
  createdAt: iso(row.createdAt),
});

// Who saved the versions after `after`, up to `upTo` when given, the viewer left out with
// `others`.
async function editorsAfter(
  documentId: number,
  userId: string,
  after: number,
  upTo: number | null,
  others: boolean,
): Promise<{ people: Person[]; saved: number }> {
  const rows = await db
    .select({ userId: projectDocumentRevision.createdByUserId })
    .from(projectDocumentRevision)
    .where(
      and(
        readableVersions(documentId, userId),
        gt(projectDocumentRevision.version, after),
        upTo === null ? undefined : lte(projectDocumentRevision.version, upTo),
        others
          ? or(
              isNull(projectDocumentRevision.createdByUserId),
              ne(projectDocumentRevision.createdByUserId, userId),
            )
          : undefined,
      ),
    )
    .orderBy(asc(projectDocumentRevision.version));
  const ids = [...new Set(rows.flatMap((row) => (row.userId ? [row.userId] : [])))];
  const people = ids.length
    ? await db
        .select({ id: user.id, name: user.name, image: user.image })
        .from(user)
        .where(inArray(user.id, ids))
    : [];
  return { people: ids.flatMap((id) => people.filter((one) => one.id === id)), saved: rows.length };
}

// The page at version `from` and at version `to`, the current one without `to`, with the
// people who edited it in between. Null for a page the viewer cannot read.
export async function getDocumentChanges(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  from: number,
  to: number | null,
) {
  if (!(await selectDocument(db, space, documentId, userId))) return null;
  const after = await versionAt(documentId, userId, to);
  if (!after) return null;
  // Before its first readable version the comparison starts at that version.
  const before =
    (await versionAt(documentId, userId, Math.min(from, after.version))) ??
    (
      await db
        .select(versionColumns)
        .from(projectDocumentRevision)
        .where(readableVersions(documentId, userId))
        .orderBy(asc(projectDocumentRevision.version))
        .limit(1)
    )[0]!;
  const { people } = await editorsAfter(documentId, userId, before.version, after.version, false);
  return { from: versionOf(before), to: versionOf(after), editors: people };
}

// Records that the viewer has the page open at its current version. Answers the version they
// had open before and who else saved a version since; `unseen` is null on a first visit or when
// only the viewer edited it. Null for a page the viewer cannot read.
export async function visitDocument(space: DocumentSpace, documentId: number, userId: string) {
  const page = await selectDocument(db, space, documentId, userId);
  if (!page) return null;
  const [previous] = await db
    .select({ version: documentVisit.version })
    .from(documentVisit)
    .where(and(eq(documentVisit.documentId, documentId), eq(documentVisit.userId, userId)));
  await db
    .insert(documentVisit)
    .values({ documentId, userId, version: page.version })
    .onConflictDoUpdate({
      target: [documentVisit.documentId, documentVisit.userId],
      set: {
        version: sql`greatest(${documentVisit.version}, excluded.version)`,
        visitedAt: new Date(),
      },
    });
  if (!previous || previous.version >= page.version) return { unseen: null };
  const { people, saved } = await editorsAfter(documentId, userId, previous.version, null, true);
  return { unseen: saved > 0 ? { from: previous.version, editors: people } : null };
}
