import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import type { EstimateSettings } from '@/lib/api/endpoints/settings';
import { usePermissions } from '@/hooks/usePermissions';
import { useUpdateEstimates } from '../services/settings.service';
import { parseLimitHours } from '../utils/dailyLimit';

// The estimate kinds of the project, whether its members log time and how much a day. A switch
// saves on change, the limit when its field loses focus; a failed save puts the stored value back. The current state comes with the project
// payload the Shell already loaded, so there is nothing to fetch here.
export interface EstimatesForm {
  editable: boolean;
  points: boolean;
  setPoints: (v: boolean) => void;
  time: boolean;
  setTime: (v: boolean) => void;
  logging: boolean;
  setLogging: (v: boolean) => void;
  // In hours, empty for no limit.
  dailyLimit: string;
  saveDailyLimit: (v: string) => Promise<void>;
}

export function useEstimatesForm(project: Project): EstimatesForm {
  const t = useTranslations('settings.configuration');
  const { can } = usePermissions();
  const update = useUpdateEstimates(project.ref);
  const {
    pointsEstimateEnabled: points,
    timeEstimateEnabled: time,
    timeLoggingEnabled: logging,
    dailyLogLimitMinutes: dailyLimitMinutes,
  } = project;
  const [shown, setShown] = useState<EstimateSettings>({
    points,
    time,
    logging,
    dailyLimitMinutes,
  });

  useEffect(() => {
    setShown({ points, time, logging, dailyLimitMinutes });
  }, [points, time, logging, dailyLimitMinutes]);

  // Throws when the save fails, so the limit stays in its field.
  async function change(patch: Partial<EstimateSettings>) {
    const next = { ...shown, ...patch };
    setShown(next);
    try {
      await update.mutateAsync(next);
      toast.success(t('saved'));
    } catch (err) {
      setShown({ points, time, logging, dailyLimitMinutes });
      throw err;
    }
  }

  const toggle = (patch: Partial<EstimateSettings>) => void change(patch).catch(() => undefined);

  return {
    points: shown.points,
    time: shown.time,
    logging: shown.logging,
    dailyLimit: shown.dailyLimitMinutes == null ? '' : String(shown.dailyLimitMinutes / 60),
    editable: can('workflow_config', 'edit'),
    setPoints: (v) => toggle({ points: v }),
    setTime: (v) => toggle({ time: v }),
    setLogging: (v) => toggle({ logging: v }),
    saveDailyLimit: (v) => change({ dailyLimitMinutes: parseLimitHours(v) }),
  };
}
