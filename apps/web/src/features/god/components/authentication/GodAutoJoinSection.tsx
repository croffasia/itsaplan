'use client';

import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsRow from '@/components/common/page/SettingsRow';
import SettingsSection from '@/components/common/page/SettingsSection';
import type { GodPolicyForm } from '../../hooks/useGodPolicyForm';
import { useJoinTargetsQuery } from '../../services/god.service';
import GodAutoJoinSelectRow from './GodAutoJoinSelectRow';
import GodAutoJoinTeamPick from './GodAutoJoinTeamPick';

const NONE = 'none';

// What an account made without an invitation does: ask workspaces to add it, or join a team, and
// a project of it, on its own.
export default function GodAutoJoinSection({ policy }: { policy: GodPolicyForm }) {
  const t = useTranslations('god.authentication.autoJoin');
  const { data: teams = [] } = useJoinTargetsQuery();
  const target = policy.autoJoin;
  const team = target ? teams.find((one) => one.id === target.teamId) : undefined;
  const disabled = policy.saving;

  function setMode(mode: string) {
    const first = teams[0];
    policy.setAutoJoin(
      mode === 'auto' && first
        ? { teamId: first.id, teamRole: 'member', projectId: null, roleId: null }
        : null,
    );
  }

  return (
    <SettingsSection title={t('title')} description={t('hint')}>
      <SettingsCard className="divide-y divide-border/60">
        <GodAutoJoinSelectRow
          title={t('mode')}
          description={t('modeHint')}
          note={teams.length === 0 ? t('noTeams') : undefined}
          value={target ? 'auto' : 'request'}
          options={[
            { value: 'request', label: t('request') },
            { value: 'auto', label: t('auto'), disabled: teams.length === 0 },
          ]}
          onChange={setMode}
          disabled={disabled}
        />
        {target && (
          <>
            <SettingsRow
              title={t('team')}
              description={t('teamHint')}
              control={
                <GodAutoJoinTeamPick
                  value={team}
                  teams={teams}
                  label={t('team')}
                  disabled={disabled}
                  onChange={(one) =>
                    policy.setAutoJoin({
                      ...target,
                      teamId: one.id,
                      projectId: null,
                      roleId: null,
                    })
                  }
                />
              }
            />
            <GodAutoJoinSelectRow
              title={t('rank')}
              description={t('rankHint')}
              value={target.teamRole}
              options={[
                { value: 'member', label: t('member') },
                { value: 'manager', label: t('manager') },
              ]}
              onChange={(value) =>
                policy.setAutoJoin({
                  ...target,
                  teamRole: value === 'manager' ? 'manager' : 'member',
                })
              }
              disabled={disabled}
            />
            <GodAutoJoinSelectRow
              title={t('project')}
              description={t('projectHint')}
              value={target.projectId === null ? NONE : String(target.projectId)}
              options={[
                { value: NONE, label: t('noProject') },
                ...(team?.projects ?? []).map((one) => ({
                  value: String(one.id),
                  label: one.name,
                })),
              ]}
              onChange={(value) =>
                policy.setAutoJoin({
                  ...target,
                  projectId: value === NONE ? null : Number(value),
                  roleId: null,
                })
              }
              disabled={disabled}
            />
            {target.projectId !== null && (
              <GodAutoJoinSelectRow
                title={t('role')}
                description={t('roleHint')}
                value={target.roleId === null ? NONE : String(target.roleId)}
                options={[
                  { value: NONE, label: t('defaultRole') },
                  ...(team?.roles ?? []).map((one) => ({ value: String(one.id), label: one.name })),
                ]}
                onChange={(value) =>
                  policy.setAutoJoin({ ...target, roleId: value === NONE ? null : Number(value) })
                }
                disabled={disabled}
              />
            )}
          </>
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
