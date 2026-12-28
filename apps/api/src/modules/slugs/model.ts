import { t } from 'elysia';
import { SLUG_PATTERN } from '@repo/db';

export const slugParams = t.Object({
  slug: t.String({ pattern: SLUG_PATTERN, description: 'A team or workspace slug.' }),
});

export const SlugResponse = t.Object({
  redirects: t.Boolean({
    description:
      'A team or workspace had the slug before its last change, and web paths with it lead ' +
      'there. Taking the slug ends that.',
  }),
});
