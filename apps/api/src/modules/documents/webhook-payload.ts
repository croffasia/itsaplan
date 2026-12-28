import { db, documentComment, project, projectDocument, team, user, workspace } from '@repo/db';
import { eq } from 'drizzle-orm';
import { iso } from '#shared/lib';
import { emitWebhookEvents } from '#modules/webhooks/emit';
import { documentUrl, webTeamPath } from '#modules/teams/ref';
import type { DocumentSpace } from './space';

type DocumentCommentEvent =
  'document_comment.created' | 'document_comment.updated' | 'document_comment.deleted';

// A comment on a public page of a project is an event of that project, for its webhooks and the
// listeners of onProjectEvent. A private page sends none: a project webhook is not one of the
// people the page is shared with. A team or workspace page has no project to send it to.
export async function emitDocumentCommentEvent(
  space: DocumentSpace,
  eventType: DocumentCommentEvent,
  comment: typeof documentComment.$inferSelect,
  actorUserId: string,
): Promise<void> {
  if (space.projectId === null) return;
  await emitWebhookEvents(
    space.projectId,
    eventType,
    async () => {
      const [row] = await db
        .select({
          title: projectDocument.title,
          isPrivate: projectDocument.isPrivate,
          key: project.key,
          teamId: team.id,
          teamSlug: team.slug,
          workspaceSlug: workspace.slug,
        })
        .from(projectDocument)
        .innerJoin(project, eq(project.id, projectDocument.projectId))
        .innerJoin(team, eq(team.id, project.teamId))
        .innerJoin(workspace, eq(workspace.id, team.workspaceId))
        .where(eq(projectDocument.id, comment.documentId));
      if (!row || row.isPrivate) return [];
      const [author] = comment.authorId
        ? await db.select({ name: user.name }).from(user).where(eq(user.id, comment.authorId))
        : [];
      const page = documentUrl(
        webTeamPath({ id: row.teamId, slug: row.teamSlug, workspaceSlug: row.workspaceSlug }),
        row.key,
        comment.documentId,
      );
      return [
        {
          id: comment.id,
          documentId: comment.documentId,
          parentId: comment.parentId,
          authorId: comment.authorId,
          authorName: author?.name ?? null,
          body: comment.body,
          quote: comment.quote,
          resolvedAt: comment.resolvedAt ? iso(comment.resolvedAt) : null,
          createdAt: iso(comment.createdAt),
          updatedAt: iso(comment.updatedAt),
          url: `${page}?comment=${comment.id}`,
          document: { id: comment.documentId, title: row.title, url: page },
        },
      ];
    },
    actorUserId,
  );
}
