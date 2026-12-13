'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterSet } from '@/utils/filters';
import { projectLabel, type MoveTarget } from '@/utils/mergedProjects';
import { reachableProjects } from '@/utils/project';
import MoveIssueDialog from '@/features/issue/components/actions/MoveIssueDialog';

export interface MoveRequest extends MoveTarget {
  own: ProjectDetail;
  issue: Issue;
}

interface MoveToProject {
  request: (request: MoveRequest) => void;
  // The projects a drop may move an issue to: the ones the board's filters leave reachable.
  projects: ProjectDetail[];
}

const MoveToProjectContext = createContext<MoveToProject | null>(null);

// A board drop that moves an issue to another project asks first, in the move dialog with
// that project and column picked. The board stays open.
export function MoveToProjectProvider({
  project,
  filters,
  children,
}: {
  project: ProjectDetail;
  filters: FilterSet;
  children: ReactNode;
}) {
  const t = useTranslations('workItems.boardDrop');
  const [request, setRequest] = useState<MoveRequest | null>(null);
  const move = useMemo(
    () => ({ request: setRequest, projects: reachableProjects(project, filters) }),
    [project, filters],
  );

  return (
    <MoveToProjectContext.Provider value={move}>
      {children}
      {request && (
        <MoveIssueDialog
          project={request.own}
          issue={request.issue}
          fixedTarget={{
            ref: request.target.project.ref,
            name: projectLabel(request.target.project),
            columnId: request.columnId,
          }}
          onMoved={(moved) => toast.success(t('moved', { identifier: moved.identifier }))}
          onClose={() => setRequest(null)}
        />
      )}
    </MoveToProjectContext.Provider>
  );
}

// Null outside a board's layouts.
export const useMoveToProject = () => useContext(MoveToProjectContext);
