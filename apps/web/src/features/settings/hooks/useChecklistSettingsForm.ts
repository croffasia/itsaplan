import { useEffect, useState } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import { useUpdateChecklistSettings } from '../services/settings.service';

// Saved by the Configuration page header together with the rest of the page. The value
// comes with the project payload, the same as the estimates.
export interface ChecklistSettingsForm {
  editable: boolean;
  saving: boolean;
  save: () => Promise<void>;
  requireClosed: boolean;
  setRequireClosed: (v: boolean) => void;
}

export function useChecklistSettingsForm(project: Project): ChecklistSettingsForm {
  const { can } = usePermissions();
  const update = useUpdateChecklistSettings(project.ref);
  const [requireClosed, setRequireClosed] = useState(project.requireClosedChecklists);

  useEffect(() => {
    setRequireClosed(project.requireClosedChecklists);
  }, [project.requireClosedChecklists]);

  async function save() {
    await update.mutateAsync({ requireClosedChecklists: requireClosed });
  }

  return {
    editable: can('workflow_config', 'edit'),
    saving: update.isPending,
    save,
    requireClosed,
    setRequireClosed,
  };
}
