import { useState } from 'react';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import InitiativeDialog from '@/components/common/overlay/InitiativeDialog';
import InitiativePickerDialog from '@/components/common/overlay/InitiativePickerDialog';

export type PickedInitiative = { id: number; title: string };

// The search for the initiative that issues of `project` join, which can give way to the dialog
// making a new one led by the project's team. `value` is undefined for several issues; for one,
// `onPick` runs only when the pick differs from it.
export default function IssueInitiativePicker({
  project,
  value,
  onPick,
  onClose,
}: {
  project: ProjectScaffold;
  value: number | null | undefined;
  onPick: (initiative: PickedInitiative | null) => void;
  onClose: () => void;
}) {
  const { can } = usePermissions();
  const [creating, setCreating] = useState(false);
  const workspaceId =
    useWorkspacesQuery().data?.find((w) => w.slug === project.project.workspaceSlug)?.id ?? null;

  if (creating) {
    return (
      <InitiativeDialog projectKey={project.project.ref} onClose={onClose} onCreated={onPick} />
    );
  }
  return (
    <InitiativePickerDialog
      workspaceId={workspaceId}
      projectId={project.project.id}
      value={value}
      onPick={(picked) => {
        onClose();
        if (value === undefined || (picked?.id ?? null) !== value) onPick(picked);
      }}
      onCreate={can('initiatives', 'create') ? () => setCreating(true) : undefined}
      onClose={onClose}
    />
  );
}
