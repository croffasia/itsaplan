'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Switch } from '@/components/ui/switch';
import TeamCyclesOffDialog from './TeamCyclesOffDialog';
import TeamCyclesOnDialog from './TeamCyclesOnDialog';

// Whether the team plans in team cycles or each project in its own. The switch only opens
// a dialog: switching finishes, deletes and moves cycles, so it says what it does and
// takes effect when confirmed.
export default function TeamCyclesSection({ team }: { team: Team }) {
  const t = useTranslations('teams.cycles');
  const [switching, setSwitching] = useState(false);
  const managesWorkspace =
    useWorkspacesQuery().data?.some((w) => w.id === team.workspaceId && w.role !== null) ?? false;
  const canManage = team.role !== 'member' || managesWorkspace;
  const on = team.teamCycles;

  return (
    <SettingsSection title={t('title')} description={t('hint')}>
      <SettingsCard className="flex items-center justify-between gap-6 p-4">
        <div className="space-y-0.5">
          <span className="text-sm font-medium">{t('teamCycles')}</span>
          <p className="text-sm text-muted-foreground">
            {on ? t('teamCyclesOn') : t('teamCyclesOff')}
            {!canManage && ` ${t('managerOnly')}`}
          </p>
        </div>
        {canManage ? (
          <Switch
            checked={on}
            onCheckedChange={() => setSwitching(true)}
            aria-label={t('teamCycles')}
          />
        ) : (
          <OnOffStatus on={on}>{on ? t('on') : t('off')}</OnOffStatus>
        )}
      </SettingsCard>

      {switching &&
        (on ? (
          <TeamCyclesOffDialog team={team} onClose={() => setSwitching(false)} />
        ) : (
          <TeamCyclesOnDialog team={team} onClose={() => setSwitching(false)} />
        ))}
    </SettingsSection>
  );
}
