'use client';

import { useQuery } from '@tanstack/react-query';
import { listInstanceProblems } from '@/lib/api/endpoints/god';
import { qk } from '@/services/queryKeys';

// The configuration problems of the instance, for god mode's Problems section and the mark on
// the God mode entry. The route is owner-only, so the rail disables the query for everyone else
// instead of asking and taking a 403. It keeps the app's default staleTime: once that has passed,
// opening the section reads the list again after a fix and a restart, and the mark follows.
export function useInstanceProblemsQuery(enabled = true) {
  return useQuery({
    queryKey: qk.instanceProblems,
    queryFn: () => listInstanceProblems(),
    enabled,
  });
}
