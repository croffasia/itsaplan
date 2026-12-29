import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncSubscribe } from '@/context/syncContext';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { ApiError } from '@/lib/api/core/client';
import {
  changeRelease,
  createRelease,
  getRelease,
  listReleases,
  releaseCandidates,
  type ReleaseChange,
  type ReleaseFields,
} from '@/lib/api/endpoints/releases';
import { revScope } from '@/utils/revScopes';

const releases = (teamId: number) => ['releases', teamId] as const;

// A transient refresh failure must not unmount an editor. A refusal must hide the data.
export function canKeepReleaseData(error: Error | null) {
  return !(error instanceof ApiError) || error.status >= 500;
}

export function useReleases(teamId: number) {
  const queryKey = releases(teamId);
  useLiveRefresh({ scope: revScope.releases(teamId), targets: [queryKey] });
  return useQuery({ queryKey, queryFn: () => listReleases(teamId), staleTime: 0, gcTime: 0 });
}

export function useRelease(teamId: number, id: number) {
  const query = useQuery({
    queryKey: [...releases(teamId), id],
    queryFn: () => getRelease(teamId, id),
    staleTime: 0,
    gcTime: 0,
  });
  const subscribe = useSyncSubscribe();
  const issues = query.data?.issues;
  // Issue status and cycle changes move the project board, independently of release edits.
  useEffect(() => {
    const projects = new Set(issues?.map((issue) => issue.projectId));
    const targets = [[...releases(teamId), id]];
    const stop = Array.from(projects, (projectId) =>
      subscribe({ scope: revScope.board(projectId), targets }),
    );
    return () => stop.forEach((unsubscribe) => unsubscribe());
  }, [teamId, id, subscribe, issues]);
  return query;
}

export function useReleaseCandidates(teamId: number, releaseId: number, search: string) {
  return useQuery({
    queryKey: [...releases(teamId), 'candidates', releaseId, search],
    queryFn: () => releaseCandidates(teamId, releaseId, search),
    gcTime: 0,
  });
}

export function useCreateRelease(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fields: ReleaseFields & { templateId?: number }) => createRelease(teamId, fields),
    onSuccess: () => qc.invalidateQueries({ queryKey: releases(teamId) }),
  });
}

export function useChangeRelease(teamId: number, id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: ReleaseChange & { version: number }) => changeRelease(teamId, id, patch),
    // A lost response can follow a committed edit. Reconcile before the next change.
    onSettled: () => qc.invalidateQueries({ queryKey: releases(teamId) }),
  });
}
