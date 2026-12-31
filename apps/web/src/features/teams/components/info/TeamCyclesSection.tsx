'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { useSetTeamTimezone } from '@/services/cycles.service';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import TimezonePicker, { zoneLabel } from '@/components/common/fields/TimezonePicker';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';
import { Switch } from '@/components/ui/switch';
import { useManagesWorkspace } from '../../hooks/useManagesWorkspace';
import TeamCyclesOffDialog from './TeamCyclesOffDialog';
import TeamCyclesOnDialog from './TeamCyclesOnDialog';

// Whether the team plans in team cycles or each project in its own, and the timezone both
// kinds run in. The switch only opens a dialog: switching finishes, deletes and moves cycles,
// so it says what it does and takes effect when confirmed.
export default function TeamCyclesSection({ team }: { team: Team }) {
  const t = useTranslations('teams.cycles');
  const [switching, setSwitching] = useState(false);
  const managesWorkspace = useManagesWorkspace(team.workspaceId);
  const canManage = team.role !== 'member' || managesWorkspace;
  const on = team.teamCycles;
  const setTimezone = useSetTeamTimezone(team.id);

  async function saveTimezone(timezone: string) {
    if (timezone === team.timezone) return;
    await setTimezone.mutateAsync(timezone);
    toast.success(t('timezoneSaved'));
  }

  return (
    <SettingsSection title={t('title')} description={t('hint')}>
      <SettingsCard className="divide-y divide-border/60">
        <div className="flex items-center justify-between gap-6 p-4">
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
        </div>
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="space-y-0.5">
            <span className="text-sm font-medium">{t('timezone')}</span>
            <p className="text-sm text-muted-foreground">{t('timezoneHint')}</p>
          </div>
          {canManage ? (
            <TimezonePicker
              value={team.timezone}
              onChange={saveTimezone}
              disabled={setTimezone.isPending}
              aria-label={t('timezone')}
            />
          ) : (
            <span dir="ltr" className="text-sm text-muted-foreground">
              {zoneLabel(team.timezone)}
            </span>
          )}
        </div>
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
