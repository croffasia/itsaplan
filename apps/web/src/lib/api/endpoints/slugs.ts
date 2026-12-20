import { request } from '@/lib/api/core/client';

// `redirects`: a team or workspace had the slug before its last change, and paths with it lead
// there until another one takes it.
export interface SlugStatus {
  redirects: boolean;
}

export const getSlug = (slug: string) => request<SlugStatus>(`/slugs/${encodeURIComponent(slug)}`);
