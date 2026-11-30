import { useAllProjectsScopes } from '@/cloud';
import { CORE_SCOPES } from '@/components/layout/utils/allProjectsScopes';

// The kinds of All projects scope this build has: the core's and those an edition adds.
export function useScopeKinds() {
  return useAllProjectsScopes(CORE_SCOPES);
}
