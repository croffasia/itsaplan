'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAppVersion,
  getReleaseHistory,
  getUpdateStatus,
  checkForUpdates,
} from '@/lib/api/endpoints/updates';
import { useSession } from '@/lib/auth-client';
import { qk } from '@/services/queryKeys';

// The running version, and the release check behind the sidebar footer. The version is
// read by every signed-in user; the check is owner-only, so its query is disabled for
// everyone else instead of asking and taking a 403.

// The server reads the release feed at most this often, so a sooner refetch gets the
// same answer.
const FEED_TTL_MS = 30 * 60_000;

export function useAppVersionQuery() {
  const { data: session } = useSession();
  return useQuery({
    queryKey: qk.appVersion,
    queryFn: () => getAppVersion(),
    // The route needs a session; the login and invite screens have none.
    enabled: Boolean(session),
    // Fixed for the life of the process: it only changes when the instance restarts
    // on a new build, which reloads the page anyway.
    staleTime: Infinity,
  });
}

export function useUpdateStatusQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.updateStatus,
    queryFn: () => getUpdateStatus(),
    enabled,
    staleTime: FEED_TTL_MS,
  });
}

// No enabled flag: ReleaseHistory, its only caller, renders for the instance owner alone.
export function useReleaseHistoryQuery() {
  return useQuery({
    queryKey: qk.releaseHistory,
    queryFn: () => getReleaseHistory(),
    staleTime: FEED_TTL_MS,
  });
}

export function useCheckForUpdates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => checkForUpdates(),
    onSuccess: ({ releases, ...status }) => {
      qc.setQueryData(qk.updateStatus, status);
      qc.setQueryData(qk.releaseHistory, { ...status, releases });
    },
  });
}
