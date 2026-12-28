import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import { useUpdateChecklistSettings } from '../services/settings.service';

// Saves on change; a failed save puts the stored value back. The value comes with the project
// payload, the same as the estimates.
export interface ChecklistSettingsForm {
  editable: boolean;
  requireClosed: boolean;
  setRequireClosed: (v: boolean) => void;
}

export function useChecklistSettingsForm(project: Project): ChecklistSettingsForm {
  const t = useTranslations('settings.configuration');
  const { can } = usePermissions();
  const update = useUpdateChecklistSettings(project.ref);
  const [requireClosed, setRequireClosed] = useState(project.requireClosedChecklists);

  useEffect(() => {
    setRequireClosed(project.requireClosedChecklists);
  }, [project.requireClosedChecklists]);

  async function change(next: boolean) {
    setRequireClosed(next);
    try {
      await update.mutateAsync({ requireClosedChecklists: next });
      toast.success(t('saved'));
    } catch {
      setRequireClosed(project.requireClosedChecklists);
    }
  }

  return {
    editable: can('workflow_config', 'edit'),
    requireClosed,
    setRequireClosed: (v) => void change(v),
  };
}
