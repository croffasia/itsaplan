import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { errors } from '#shared/responses';
import { SlugResponse, slugParams } from './model';
import { getSlug } from './service';

// What the forms that set a team or workspace slug warn about before it is taken.
export const slugRoutes = new Elysia({ name: 'slugs', detail: { tags: ['Slugs'] } })
  .use(authContext)
  .get('/slugs/:slug', ({ params }) => getSlug(params.slug), {
    params: slugParams,
    response: { 200: SlugResponse, ...errors(400, 401) },
    detail: {
      summary: 'Check a slug',
      description:
        'Whether web paths with the slug still lead to the team or workspace that had it before.',
    },
  });
