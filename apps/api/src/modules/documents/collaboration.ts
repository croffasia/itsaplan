import { db, documentCollaboration, documentStep, projectDocument } from '@repo/db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { Step, Mapping } from '@tiptap/pm/transform';
import { DOCUMENT_BLOCK_TYPES } from '@repo/editor';
import { HttpError } from '#shared/lib';
import { assertValidDocumentContentJson } from './service';
import { convertedJson } from './markdown';
import { collaborationSchema } from './collaboration-schema';
import { documentVisibleTo } from './access';
import { documentMentionHandles, fanOutTextMentions } from './mentions';
import { inSpace, type DocumentSpace } from './space';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function lockVisibleDocument(
  tx: Transaction,
  space: DocumentSpace,
  documentId: number,
  userId: string,
  editing = false,
) {
  const [document] = await tx
    .select()
    .from(projectDocument)
    .where(visibleDocument(space, documentId, userId))
    .for('update');
  if (!document) throw new HttpError(404, 'Document not found');
  if (editing && (document.isLocked || document.archivedAt))
    throw new HttpError(409, 'This document is read-only');
  return document;
}

export async function openDocumentSession(
  space: DocumentSpace,
  documentId: number,
  userId: string,
) {
  // Converted before the page is locked, and kept for the transaction: a conversion holds the
  // api's one thread.
  const [stored] = await db
    .select({ content: projectDocument.content })
    .from(projectDocument)
    .where(
      and(
        visibleDocument(space, documentId, userId),
        isNull(projectDocument.contentJson),
        isNull(projectDocument.archivedAt),
        eq(projectDocument.isLocked, false),
      ),
    );
  if (stored) convertedJson(stored.content);
  return db.transaction(async (tx) => {
    const document = await lockVisibleDocument(tx, space, documentId, userId, true);
    const [existing] = await tx
      .select()
      .from(documentCollaboration)
      .where(eq(documentCollaboration.documentId, documentId));
    if (existing && document.contentJson) return { ...existing, contentJson: document.contentJson };
    // A page stored without editor JSON gets it in its first session.
    const json = document.contentJson ?? convertedJson(document.content);
    if (!json) throw new HttpError(400, 'This page is too large to open in the editor.');
    assertValidDocumentContentJson(json);
    let normalized: Record<string, unknown>;
    try {
      const node = collaborationSchema.nodeFromJSON(json);
      node.check();
      normalized = node.toJSON();
      const ids = new Set<unknown>();
      const addIds = (value: Record<string, unknown>) => {
        if (DOCUMENT_BLOCK_TYPES.includes(String(value.type))) {
          const attrs = (value.attrs ?? {}) as Record<string, unknown>;
          const id = attrs.blockId && !ids.has(attrs.blockId) ? attrs.blockId : crypto.randomUUID();
          ids.add(id);
          value.attrs = { ...attrs, blockId: id };
        }
        if (Array.isArray(value.content)) value.content.forEach(addIds);
      };
      addIds(normalized);
    } catch {
      throw new HttpError(400, 'Invalid document structure');
    }
    // The JSON and block ids are built from what the page holds, so the page keeps its
    // version and its last editor: opening it is not an edit.
    if (JSON.stringify(document.contentJson) !== JSON.stringify(normalized))
      await tx
        .update(projectDocument)
        .set({ contentJson: normalized })
        .where(eq(projectDocument.id, documentId));
    // The session is made after the page write: that write ends any session of the page.
    await tx.delete(documentStep).where(eq(documentStep.documentId, documentId));
    const [session] = await tx.insert(documentCollaboration).values({ documentId }).returning();
    return { ...session!, contentJson: normalized };
  });
}

export async function getDocumentSteps(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  epoch: string,
  version: number,
) {
  // One statement sees one snapshot: the session and its steps agree without a lock.
  const [session] = await db.execute<{
    documentVersion: number;
    epoch: string | null;
    version: number | null;
    steps: { version: number; step: Record<string, unknown>; clientId: string }[];
  }>(sql`
    select
      project_document.version as "documentVersion",
      s.epoch,
      s.version,
      coalesce((
        select json_agg(
          json_build_object('version', t.version, 'step', t.step, 'clientId', t.client_id)
          order by t.version
        )
        from (
          select version, step, client_id
          from document_step
          where document_id = project_document.id and version > ${version}
          order by version
          limit 1000
        ) t
      ), '[]') as steps
    from project_document
    left join document_collaboration s on s.document_id = project_document.id
    where ${visibleDocument(space, documentId, userId)}
  `);
  if (!session) throw new HttpError(404, 'Document not found');
  if (session.version === null || session.epoch !== epoch)
    throw new HttpError(409, 'The document was restored or replaced. Rejoin to continue.');
  if (version > session.version) throw new HttpError(409, 'Invalid collaboration version');
  const { steps } = session;
  if (version < session.version && steps[0]?.version !== version + 1)
    throw new HttpError(409, 'The collaboration history expired. Rejoin to continue.');
  return {
    epoch,
    version: version + steps.length,
    steps: steps.map(({ step, clientId }) => ({ step, clientId })),
    hasMore: version + steps.length < session.version,
    documentVersion: session.documentVersion,
  };
}

// A save runs every few seconds while the user types, so the session's steps, history, comment
// anchors and the page are written in one statement.
export async function saveDocumentSteps(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  input: {
    epoch: string;
    version: number;
    clientId: string;
    steps: Record<string, unknown>[];
    content: string;
  },
) {
  const updatedAt = new Date().toISOString();
  const { saved, previous, contentJson } = await db.transaction(async (tx) => {
    const document = await lockVisibleDocument(tx, space, documentId, userId, true);
    // Read after the lock: a save that waited for it sees the session the previous save left.
    // set_config marks this transaction as the session's own write, so the page keeps the session.
    const [session] = await tx.execute<{
      epoch: string;
      version: number;
      anchors: { id: string; from: number; to: number }[];
    }>(sql`
      select
        set_config('app.document_collaboration', 'true', true),
        s.epoch,
        s.version,
        coalesce((
          select json_agg(json_build_object('id', c.id, 'from', c.selection_from, 'to', c.selection_to))
          from document_comment c
          where c.document_id = s.document_id
            and not c.orphaned
            and c.selection_from is not null
            and c.selection_to is not null
        ), '[]') as anchors
      from document_collaboration s
      where s.document_id = ${documentId}
    `);
    if (!session || !document.contentJson || session.epoch !== input.epoch)
      throw new HttpError(409, 'The document was restored or replaced');
    if (session.version !== input.version)
      throw new HttpError(409, 'Receive the latest changes before saving');
    let node = collaborationSchema.nodeFromJSON(document.contentJson);
    const mapping = new Mapping();
    const accepted: Record<string, unknown>[] = [];
    try {
      for (const json of input.steps) {
        const step = Step.fromJSON(collaborationSchema, json);
        const result = step.apply(node);
        if (result.failed || !result.doc) throw new Error('Invalid step');
        node = result.doc;
        mapping.appendMap(step.getMap());
        accepted.push(step.toJSON());
      }
      node.check();
    } catch {
      throw new HttpError(400, 'Invalid document changes');
    }
    const contentJson: Record<string, unknown> = node.toJSON();
    assertValidDocumentContentJson(contentJson);
    const version = input.version + accepted.length;
    const moved = session.anchors.flatMap((anchor) => {
      const from = mapping.map(anchor.from, 1);
      const to = mapping.map(anchor.to, -1);
      if (from === anchor.from && to === anchor.to) return [];
      return [
        sql`(${anchor.id}::uuid, ${Math.min(from, to)}::integer, ${Math.max(from, to)}::integer, ${from >= to}::boolean)`,
      ];
    });
    const [saved] = await tx.execute<{
      version: number;
      title: string;
      updatedByUserId: string | null;
    }>(sql`
      with added as (
        insert into document_step (document_id, version, client_id, step)
        select ${documentId}::integer, ${input.version}::integer + t.n::integer, ${input.clientId}::text, t.step
        from jsonb_array_elements(${sql.param(accepted, documentStep.step)}::jsonb) with ordinality as t(step, n)
      ), advanced as (
        update document_collaboration set version = ${version} where document_id = ${documentId}
      )${
        version > 10_000
          ? sql`, trimmed as (
        delete from document_step where document_id = ${documentId} and version <= ${version - 10_000}
      )`
          : sql``
      }${
        moved.length
          ? sql`, moved as (
        update document_comment
        set selection_from = m.selection_from, selection_to = m.selection_to, orphaned = m.orphaned
        from (values ${sql.join(moved, sql`, `)}) as m(id, selection_from, selection_to, orphaned)
        where document_comment.id = m.id
      )`
          : sql``
      }
      update project_document
      set content_json = ${sql.param(contentJson, projectDocument.contentJson)}::jsonb,
        content = ${input.content},
        version = version + 1,
        updated_at = ${updatedAt}::timestamptz,
        updated_by_user_id = ${userId}
      where id = ${documentId}
      returning version, title, updated_by_user_id as "updatedByUserId"
    `);
    return { saved: saved!, previous: document.contentJson, contentJson };
  });
  await fanOutTextMentions({
    space,
    documentId,
    before: documentMentionHandles({ content: '', contentJson: previous }),
    after: documentMentionHandles({ content: input.content, contentJson }),
    actorUserId: userId,
  });
  return { ...saved, updatedAt };
}

function visibleDocument(space: DocumentSpace, documentId: number, userId: string) {
  return and(eq(projectDocument.id, documentId), inSpace(space), documentVisibleTo(userId));
}
