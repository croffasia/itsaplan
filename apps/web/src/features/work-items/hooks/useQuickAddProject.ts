import { useContext, useState } from 'react';
import { ShellCtx } from '@/context/shellContext';
import { createTargets } from '@/utils/mergedProjects';
import type { NewIssueDefaults } from '@/utils/project';
import { useMoveToProject } from '../context/useMoveToProject';
import {
  quickAddTarget,
  readQuickAddProject,
  writeQuickAddProject,
} from '../utils/quickAddProject';

// On a board, the projects a quick add can create in and the one it creates in, for the
// group whose `defaults` it stands in. Outside a board there are none.
export function useQuickAddProject(defaults?: NewIssueDefaults, draftProjectId?: number) {
  const shell = useContext(ShellCtx);
  const reachable = useMoveToProject()?.projects;
  const board = shell?.project?.merged ? shell.project : null;
  // Read in the initializer: a quick add mounts on a click, never in the server render.
  const [pickedId, setPickedId] = useState(() =>
    board ? readQuickAddProject(board.project.id) : null,
  );
  const targets = board
    ? createTargets(board, { ...shell?.newIssueDefaults, ...defaults }, reachable)
    : [];

  return {
    targets,
    // Keep an in-progress draft on its original project across live board updates.
    picked:
      draftProjectId == null
        ? quickAddTarget(targets, pickedId)
        : (targets.find((target) => target.project.id === draftProjectId) ?? null),
    pick(projectId: number) {
      if (board) writeQuickAddProject(board.project.id, projectId);
      setPickedId(projectId);
    },
  };
}
