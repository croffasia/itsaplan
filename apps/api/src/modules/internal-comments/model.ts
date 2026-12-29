import { t } from 'elysia';
import { PG_INT_MAX } from '#shared/lib';

const id = t.Numeric({ minimum: 1, maximum: PG_INT_MAX, multipleOf: 1 });
export const issueParams = t.Object({ issueId: id });
export const commentParams = t.Object({ issueId: id, commentId: id });
export const projectQuery = t.Object({ projectId: id });
export const pageQuery = t.Object({ projectId: id, before: t.Optional(id) });
export const commentBody = t.Object({
  body: t.String({ minLength: 1, maxLength: 10000, pattern: '\\S' }),
});

export const CommentResponse = t.Object({
  id: t.Number(),
  authorId: t.Nullable(t.String()),
  authorName: t.String(),
  body: t.String(),
  createdAt: t.String(),
  updatedAt: t.Nullable(t.String()),
});
