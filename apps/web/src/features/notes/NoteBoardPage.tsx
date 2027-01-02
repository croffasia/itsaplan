'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ReactFlowProvider } from '@xyflow/react';
import { useShell } from '@/context/shellContext';
import { ApiError } from '@/lib/api/core/client';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useRenamedTeamRedirect } from '@/hooks/useRenamedTeamRedirect';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeNotesPath, notesPath } from '@/utils/paths';
import { Skeleton } from '@/components/ui/skeleton';
import LoadFailed from '@/components/common/page/LoadFailed';
import { useNoteBoardQuery } from '@/services/noteBoards.service';
import { useProjectsQuery } from '@/services/projects.service';
import { qk } from '@/services/queryKeys';
import NoteCanvas from './components/NoteCanvas';

// A board's canvas, named in the header, opened from a Notes list under Home or in its project.
// The stickers and the access checks read the board's project, so under Home the Shell loads it
// while the board is open. A link to a project outside the workspace, or to a board that is gone,
// leads back to the list.
export default function NoteBoardPage() {
  const t = useTranslations('notes');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const qc = useQueryClient();
  const ws = useWorkspaceSlug();
  const route = useShellRoute();
  const { home } = route;
  const params = useParams<{ projectRef?: string; boardId: string }>();
  const projectRef = home ? decodeURIComponent(params.projectRef ?? '') : (route.projectKey ?? '');
  const boardId = Number(params.boardId) || null;
  const projects = useProjectsQuery();
  const known =
    !home ||
    (projects.data?.some((one) => one.ref === projectRef && one.workspaceSlug === ws) ?? false);
  const moving = useRenamedTeamRedirect(home ? projectRef : null);
  const { project, focusProject } = useShell();
  const {
    data: board,
    isError,
    error,
    refetch,
  } = useNoteBoardQuery(known ? projectRef : null, boardId);
  const gone =
    boardId === null ||
    (home && projects.isSuccess && !known && !moving) ||
    (isError && error instanceof ApiError && error.status === 404);
  const listPath = home ? homeNotesPath(ws) : notesPath(ws, projectRef);
  useDocumentTitle(
    titlePath(home ? tNav('notes') : project?.project.name, !isError && board?.name),
  );

  useEffect(() => {
    if (!home) return;
    focusProject(known ? projectRef : null);
    return () => focusProject(null);
  }, [home, focusProject, known, projectRef]);
  useEffect(() => {
    if (!gone) return;
    void qc.invalidateQueries({ queryKey: qk.projectsNoteBoardsAll() });
    router.replace(listPath);
  }, [gone, qc, router, listPath]);

  if (isError && !gone) {
    // Only a refusal means no access; any other failure may pass on a retry.
    if (!(error instanceof ApiError && error.status === 403)) {
      return <LoadFailed onRetry={() => void refetch()} />;
    }
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">
        {t('noAccess')}
      </div>
    );
  }
  if (!board || project?.project.ref !== projectRef) return <Skeleton className="m-6 flex-1" />;
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <ReactFlowProvider key={board.id}>
        <NoteCanvas projectKey={projectRef} board={board} />
      </ReactFlowProvider>
    </div>
  );
}
