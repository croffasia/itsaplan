'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { useCycleModeQuery, useCyclesQuery, useSetCycleMode } from '@/services/cycles.service';
import { cycleDefaults } from '@/utils/cycleDefaults';
import CycleForm from '@/components/common/cycle-form/CycleForm';
import Modal from '@/components/common/overlay/Modal';
import TeamCyclesEffects from './TeamCyclesEffects';

// Switching the team to team cycles, confirmed with its first cycle: the running project
// cycles hand their open issues over to it. The cycle is filled in from the team's last
// team cycle, if it ran them before.
export default function TeamCyclesOnDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const t = useTranslations('teams.cycles.switchOn');
  const tCycles = useTranslations('cycles');
  const tCommon = useTranslations('common');
  const { data: change } = useCycleModeQuery(team.id);
  const { data: all } = useCyclesQuery({ workspaceId: team.workspaceId, projectIds: null });
  const setMode = useSetCycleMode(team.id);

  if (!change || !all) {
    return (
      <Modal title={t('title')} scope={team.name} onClose={onClose}>
        <p className="text-sm text-muted-foreground">{tCommon('loading')}</p>
      </Modal>
    );
  }

  const cycles = all.filter((c) => c.teamId === team.id);
  return (
    <CycleForm
      cycles={cycles}
      defaults={cycleDefaults(cycles, (n) => tCycles('defaultName', { n }))}
      scope={team.name}
      title={t('title')}
      submitLabel={t('submit')}
      save={async (firstCycle) => {
        await setMode.mutateAsync({ on: true, firstCycle });
        toast.success(t('done'));
      }}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="text-sm">{t('description')}</p>
        <TeamCyclesEffects change={change} turningOn />
        <p className="text-sm font-medium">{t('firstCycle')}</p>
      </div>
    </CycleForm>
  );
}
