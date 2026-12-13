'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { useCycleModeQuery, useSetCycleMode } from '@/services/cycles.service';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import TeamCyclesEffects from './TeamCyclesEffects';

// Switching the team back to cycles of each project, once confirmed.
export default function TeamCyclesOffDialog({
  team,
  onClose,
}: {
  team: Team;
  onClose: () => void;
}) {
  const t = useTranslations('teams.cycles.switchOff');
  const tCommon = useTranslations('common');
  const { data: change } = useCycleModeQuery(team.id);
  const setMode = useSetCycleMode(team.id);

  return (
    <ConfirmDialog
      title={t('title')}
      confirmLabel={t('submit')}
      confirmDisabled={!change}
      onConfirm={async () => {
        await setMode.mutateAsync({ on: false });
        toast.success(t('done'));
        onClose();
      }}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="text-sm">{t('description')}</p>
        {change ? (
          <TeamCyclesEffects change={change} turningOn={false} />
        ) : (
          <p className="text-sm text-muted-foreground">{tCommon('loading')}</p>
        )}
      </div>
    </ConfirmDialog>
  );
}
