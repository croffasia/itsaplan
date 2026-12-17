import { db, slugRedirects } from '@repo/db';

export async function getSlug(slug: string) {
  return { redirects: await slugRedirects(db, slug) };
}
