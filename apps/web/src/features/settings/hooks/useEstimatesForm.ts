import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import type { EstimateSettings } from '@/lib/api/endpoints/settings';
import { usePermissions } from '@/hooks/usePermissions';
import { useUpdateEstimates } from '../services/settings.service';

// The estimate kinds of the project and whether its members log time. Each switch saves on
// change; a failed save puts the stored value back. The current state comes with the project
// payload the Shell already loaded, so there is nothing to fetch here.
export interface EstimatesForm {
  editable: boolean;
  points: boolean;
  setPoints: (v: boolean) => void;
  time: boolean;
  setTime: (v: boolean) => void;
  logging: boolean;
  setLogging: (v: boolean) => void;
}

export function useEstimatesForm(project: Project): EstimatesForm {
  const t = useTranslations('settings.configuration');
  const { can } = usePermissions();
  const update = useUpdateEstimates(project.ref);
  const {
    pointsEstimateEnabled: points,
    timeEstimateEnabled: time,
    timeLoggingEnabled: logging,
  } = project;
  const [shown, setShown] = useState<EstimateSettings>({ points, time, logging });

  useEffect(() => {
    setShown({ points, time, logging });
  }, [points, time, logging]);

  async function change(patch: Partial<EstimateSettings>) {
    const next = { ...shown, ...patch };
    setShown(next);
    try {
      await update.mutateAsync(next);
      toast.success(t('saved'));
    } catch {
      setShown({ points, time, logging });
    }
  }

  return {
    ...shown,
    editable: can('workflow_config', 'edit'),
    setPoints: (v) => void change({ points: v }),
    setTime: (v) => void change({ time: v }),
    setLogging: (v) => void change({ logging: v }),
  };
}
