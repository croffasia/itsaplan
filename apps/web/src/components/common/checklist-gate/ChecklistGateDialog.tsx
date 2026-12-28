import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { closeChecklistGate, useChecklistGate } from '@/hooks/useChecklistGate';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { projectPlace } from '@/utils/dialogPlace';
import ChecklistGateModal from './ChecklistGateModal';

// Mounted by every project page: shows the dialog the board, or the global mutation
// error handler, opens for a move into one of this project's columns refused for open
// checklist items.
export default function ChecklistGateDialog({ project }: { project: ProjectDetail }) {
  const open = useChecklistGate(project.columns);
  const column = open && project.columns.find((c) => c.id === open.gate.columnId);
  if (!open || !column) return null;
  return (
    <DialogPlaceProvider value={projectPlace(project.project)}>
      <ChecklistGateModal
        key={open.version}
        gate={open.gate}
        column={column}
        projectKey={project.project.ref}
        onMoved={open.onMoved}
        onClose={closeChecklistGate}
      />
    </DialogPlaceProvider>
  );
}
