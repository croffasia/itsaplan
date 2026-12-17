import { useMemo } from 'react';
import type { Board } from '@/lib/api/endpoints/boards';
import type { Project } from '@/lib/api/endpoints/projects';
import { mergeProjects } from '@/utils/mergedProjects';
import { useProjectsWorkItems } from './useProjectsWorkItems';

// What a merged project is made of: a board or a Home dashboard, or an initiative or a cycle
// under Home over the projects it plans into. `section` takes the projects where the person
// may read that section in place of the work items.
export type MergedSource = Pick<Board, 'id' | 'name' | 'teamIds' | 'projectIds'> & {
  key?: string;
  section?: 'dashboards';
};

// The work items of a board: every project of its teams and every project it names whose
// issues the person may read, merged into one. One request loads them all into each
// project's own query keys: a later change refetches only its project.
export function useMergedProject(board: MergedSource | null, projects: Project[]) {
  const ids = useMemo(
    () =>
      board
        ? projects
            .filter(
              (p) =>
                !p.archivedAt &&
                (board.teamIds.includes(p.teamId) || board.projectIds.includes(p.id)),
            )
            .map((p) => p.id)
        : [],
    [board, projects],
  );

  const {
    projects: loaded,
    load,
    scaffoldError,
    issuesError,
  } = useProjectsWorkItems({ ids, section: board?.section }, board != null);
  const project = useMemo(
    () => (loaded && board ? mergeProjects(loaded, board) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, board?.id, board?.name, board?.key],
  );

  return {
    project,
    // Whether the board holds no project the person may read: it then shows as empty.
    empty: load.isSuccess && load.data.length === 0,
    error: load.error ?? scaffoldError,
    issuesError,
  };
}
