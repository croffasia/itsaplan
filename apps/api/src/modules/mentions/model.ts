import { t } from 'elysia';

const place = t.Union([t.Literal('comment'), t.Literal('text')], {
  description: 'Where the mention is written: a comment, or the text itself.',
});

export const mentionCandidatesQuery = t.Object({ place });

export const issueMentionCandidatesQuery = t.Object({
  place,
  internal: t.Optional(t.BooleanString({ description: 'The comment is internal.' })),
});

export const issueMentionParams = t.Object({ projectKey: t.String() });

export const documentMentionParams = t.Object({ documentId: t.Numeric() });

export const MentionCandidateResponse = t.Object({
  userId: t.String(),
  name: t.String(),
  username: t.String(),
  image: t.Nullable(t.String()),
  kind: t.Union([t.Literal('member'), t.Literal('agent')]),
});
