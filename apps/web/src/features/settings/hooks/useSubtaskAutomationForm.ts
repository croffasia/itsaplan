import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import {
  useSubtaskAutomationQuery,
  useUpdateSubtaskAutomation,
} from '../services/settings.service';

// The subtask automations of the Configuration page. Each switch saves on change; a failed
// save puts the stored value back. The switches wait for the stored settings, so a save
// never sends a default over a value not read yet.
export interface SubtaskAutomationForm {
  editable: boolean;
  ready: boolean;
  completeParent: boolean;
  setCompleteParent: (v: boolean) => void;
  closeSubtasks: boolean;
  setCloseSubtasks: (v: boolean) => void;
}

export function useSubtaskAutomationForm(projectKey: string): SubtaskAutomationForm {
  const t = useTranslations('settings.configuration');
  const { can } = usePermissions();
  const settingsQuery = useSubtaskAutomationQuery(projectKey);
  const updateSettings = useUpdateSubtaskAutomation(projectKey);

  const [completeParent, setCompleteParent] = useState(false);
  const [closeSubtasks, setCloseSubtasks] = useState(false);

  const data = settingsQuery.data;
  useEffect(() => {
    setCompleteParent(data?.completeParent ?? false);
    setCloseSubtasks(data?.closeSubtasks ?? false);
  }, [data]);

  async function change(next: { completeParent: boolean; closeSubtasks: boolean }) {
    setCompleteParent(next.completeParent);
    setCloseSubtasks(next.closeSubtasks);
    try {
      await updateSettings.mutateAsync(next);
      toast.success(t('saved'));
    } catch {
      setCompleteParent(data?.completeParent ?? false);
      setCloseSubtasks(data?.closeSubtasks ?? false);
    }
  }

  return {
    editable: can('workflow_config', 'edit'),
    ready: settingsQuery.isSuccess,
    completeParent,
    setCompleteParent: (v) => void change({ completeParent: v, closeSubtasks }),
    closeSubtasks,
    setCloseSubtasks: (v) => void change({ completeParent, closeSubtasks: v }),
  };
}
