import { useMemo, type ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { SelectionProvider } from '../../context/useSelection';
import { BulkActionBar } from './BulkActionBar';

// The multi-select of a board layout and the bar that acts on it. `issues` are the
// ones the layout lets the user select, except the archived ones: an issue that leaves
// them (deleted, archived, filtered out, scheduled) drops from the selection. A
// read-only share selects nothing, so it gets no bar, and neither does a board: the bulk
// actions run in one project.
export function BulkSelection({
  project,
  issues,
  readOnly,
  children,
}: {
  project: ProjectDetail;
  issues: Issue[];
  readOnly?: boolean;
  children: ReactNode;
}) {
  const selects = !readOnly && !project.merged;
  const validIds = useMemo(
    () => new Set(selects ? issues.filter((i) => !i.archivedAt).map((i) => i.id) : []),
    [issues, selects],
  );
  return (
    <SelectionProvider validIds={validIds}>
      {children}
      {selects && <BulkActionBar project={project} />}
    </SelectionProvider>
  );
}
