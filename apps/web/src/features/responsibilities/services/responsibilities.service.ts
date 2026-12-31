import { useEffect, useMemo } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSyncSubscribe } from '@/context/syncContext';
import {
  getResponsibilities,
  saveResponsibilities,
  type MatrixConfig,
} from '@/lib/api/endpoints/responsibilities';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { matrixProjects } from '../utils/matrix';

export function useResponsibilities(workspaceId: number) {
  const query = useInfiniteQuery({
    queryKey: qk.responsibilities(workspaceId),
    queryFn: ({ pageParam }) => getResponsibilities(workspaceId, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextCursor,
    gcTime: 0,
  });
  const subscribe = useSyncSubscribe();
  const projects = useMemo(() => matrixProjects(query.data?.pages ?? []), [query.data]);
  useEffect(() => {
    const targets = [qk.responsibilities(workspaceId)];
    const stop = (projects ?? []).map((project) =>
      subscribe({ scope: revScope.board(project.id), targets }),
    );
    return () => stop.forEach((unsubscribe) => unsubscribe());
  }, [projects, subscribe, workspaceId]);
  return { query, projects: projects ?? [], changed: projects === null };
}

export function useSaveResponsibilities(workspaceId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      ref,
      config,
      previous,
    }: {
      ref: string;
      config: MatrixConfig;
      previous: MatrixConfig;
    }) => saveResponsibilities(ref, config, previous),
    onSettled: () => client.invalidateQueries({ queryKey: qk.responsibilities(workspaceId) }),
  });
}
