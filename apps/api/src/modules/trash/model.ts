import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';

export const TrashKindSchema = t.Union([
  t.Literal('issue'),
  t.Literal('comment'),
  t.Literal('attachment'),
]);

export type TrashKind = 'issue' | 'comment' | 'attachment';

export const trashProjectParams = t.Object({
  projectKey: t.String(),
});

export const trashListQuery = t.Object({
  kind: t.Optional(TrashKindSchema),
  ...pageQueryFields,
});

export const trashItemParams = t.Object({
  projectKey: t.String(),
  kind: TrashKindSchema,
  id: t.String({ minLength: 1, maxLength: 64 }),
});

const TrashActorSchema = t.Object({
  id: t.String(),
  name: t.String(),
  image: t.Nullable(t.String()),
});

export const TrashItemResponse = t.Object({
  kind: TrashKindSchema,
  id: t.String(),
  title: t.String(),
  issueIdentifier: t.String(),
  issueTitle: t.Nullable(t.String()),
  issueId: t.Number(),
  subtaskCount: t.Number(),
  commentCount: t.Number(),
  attachmentCount: t.Number(),
  replyCount: t.Number(),
  contentType: t.Nullable(t.String()),
  sizeBytes: t.Nullable(t.Number()),
  parentDeleted: t.Boolean(),
  deletedAt: t.String(),
  deletedBy: t.Nullable(TrashActorSchema),
  canRestore: t.Boolean(),
  canDelete: t.Boolean(),
});

export const TrashPageResponse = pageResponse(TrashItemResponse);

export const TrashRestoreResponse = t.Object({
  kind: TrashKindSchema,
  id: t.String(),
  restoredCount: t.Number(),
});
