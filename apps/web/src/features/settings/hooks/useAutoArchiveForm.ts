import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { AutoArchiveSettings } from '@/lib/api/endpoints/settings';
import { usePermissions } from '@/hooks/usePermissions';
import { useAutoArchiveQuery, useUpdateAutoArchive } from '../services/settings.service';

// Default day counts prefilled when a state group's auto-archive is switched on.
const DEFAULT_COMPLETED_DAYS = 28;
const DEFAULT_CANCELED_DAYS = 7;

interface Thresholds {
  completedOn: boolean;
  completedDays: string;
  canceledOn: boolean;
  canceledDays: string;
}

function thresholdsOf(data: AutoArchiveSettings | undefined): Thresholds {
  return {
    completedOn: data?.completedDays != null,
    completedDays: String(data?.completedDays ?? DEFAULT_COMPLETED_DAYS),
    canceledOn: data?.canceledDays != null,
    canceledDays: String(data?.canceledDays ?? DEFAULT_CANCELED_DAYS),
  };
}

// The auto-archive thresholds. A switch saves on change, a day count when its field loses
// focus; a failed save puts the stored value back. The rows wait for the stored settings, so
// a save never sends a default over a value not read yet.
export interface AutoArchiveForm extends Thresholds {
  editable: boolean;
  ready: boolean;
  setCompletedOn: (v: boolean) => void;
  saveCompletedDays: (v: string) => Promise<void>;
  setCanceledOn: (v: boolean) => void;
  saveCanceledDays: (v: string) => Promise<void>;
}

export function useAutoArchiveForm(projectKey: string): AutoArchiveForm {
  const t = useTranslations('settings.configuration');
  const { can } = usePermissions();
  const settingsQuery = useAutoArchiveQuery(projectKey);
  const updateSettings = useUpdateAutoArchive(projectKey);

  const data = settingsQuery.data;
  const stored = thresholdsOf(data);
  const [shown, setShown] = useState(stored);
  useEffect(() => {
    setShown(thresholdsOf(data));
  }, [data]);

  // Throws when the save fails, so a day count stays in its field.
  async function change(patch: Partial<Thresholds>) {
    const next = { ...shown, ...patch };
    setShown(next);
    try {
      await updateSettings.mutateAsync({
        completedDays: next.completedOn ? Number(next.completedDays) : null,
        canceledDays: next.canceledOn ? Number(next.canceledDays) : null,
      });
      toast.success(t('saved'));
    } catch (err) {
      setShown(stored);
      throw err;
    }
  }

  const toggle = (patch: Partial<Thresholds>) => void change(patch).catch(() => undefined);
  return {
    ...shown,
    editable: can('workflow_config', 'edit'),
    ready: settingsQuery.isSuccess,
    setCompletedOn: (v) => toggle({ completedOn: v }),
    saveCompletedDays: (v) => change({ completedDays: v }),
    setCanceledOn: (v) => toggle({ canceledOn: v }),
    saveCanceledDays: (v) => change({ canceledDays: v }),
  };
}
