import { useMemo } from 'react';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueGroup } from '@/utils/project';
import { groupColumn, moveTargets, projectOfIssue } from '@/utils/mergedProjects';
import { useMoveToProject } from '../context/useMoveToProject';
import { draggedIds } from '../utils/dnd';
import { useActiveDrag } from './useActiveDrag';

export interface ProjectZone {
  project: ProjectDetail;
  columnId: number;
  // The dragged card's own project: a drop there moves the card within it.
  own: boolean;
}

export interface ProjectZones {
  issue: BoardIssue;
  // The issues the drag carries: the grabbed card, or the selection it is part of.
  ids: number[];
  own: ProjectDetail;
  zones: ProjectZone[];
}

export const zonePrefix = (group: IssueGroup) => `zone:${group.key}:`;

// On a board, while a card is dragged, a status column splits into one drop zone per
// project that has the column and that the card may land in: its own project first, then
// each project it may move to among the ones the board's filters leave reachable. Null when
// it may move to none, and the column stays whole.
export function useProjectZones(project: ProjectDetail, group: IssueGroup): ProjectZones | null {
  const active = useActiveDrag();
  const activeId = active ? Number(active.id) : null;
  const assign = group.assign;
  const reachable = useMoveToProject()?.projects;

  return useMemo(() => {
    if (!project.merged || !assign || activeId == null) return null;
    const issue = project.issues.find((i) => i.id === activeId);
    if (!issue) return null;
    const own = projectOfIssue(project, issue.projectId);
    const others = moveTargets(project, own, assign, reachable);
    if (others.length === 0) return null;
    const ownColumn = groupColumn(project, own, assign);
    return {
      issue,
      ids: draggedIds(active),
      own,
      zones: [
        ...(ownColumn != null ? [{ project: own, columnId: ownColumn, own: true }] : []),
        ...others.map(({ target, columnId }) => ({ project: target, columnId, own: false })),
      ],
    };
  }, [project, assign, active, activeId, reachable]);
}
