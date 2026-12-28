import { useQuery, type QueryClient } from '@tanstack/react-query';
import { getSlug } from '@/lib/api/endpoints/slugs';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { qk } from '@/services/queryKeys';
import { SLUG_PATTERN } from '@/utils/teamSlug';

// Whether taking `slug` ends the redirect of another team or workspace. Asked once the value
// stays still, for a valid slug that is none of `own`: the caller's current and previous ones.
export function useSlugRedirects(slug: string, own: (string | null)[]): boolean {
  const settled = useDebouncedValue(slug, 300);
  const asked = SLUG_PATTERN.test(settled) && !own.includes(settled);
  const { data } = useQuery({
    queryKey: qk.slug(settled),
    queryFn: () => getSlug(settled),
    enabled: asked,
  });
  return asked && settled === slug && data?.redirects === true;
}

// The cached lists after a team or workspace takes `slug`, as the API's releaseSlug leaves them:
// no other one keeps it as its previous slug, so no path is sent on to the wrong one.
export function releaseCachedSlug(qc: QueryClient, slug: string) {
  const release = <T extends { previousSlug: string | null }>(list: T[] | undefined) =>
    list?.map((one) => (one.previousSlug === slug ? { ...one, previousSlug: null } : one));
  qc.setQueryData<Team[]>(qk.teams, release);
  qc.setQueryData<WorkspaceSummary[]>(qk.workspaces, release);
}
