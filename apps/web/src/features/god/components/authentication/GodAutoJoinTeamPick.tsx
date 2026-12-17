'use client';

import { useTranslations } from 'next-intl';
import type { JoinTarget } from '@/lib/api/endpoints/god';
import PickField from '@/components/common/fields/PickField';
import PopoverPick from '@/components/common/fields/PopoverPick';
import TeamMark from '@/components/common/TeamMark';

// The team a new account joins: the instance's teams by workspace, with a search on the team and
// its workspace. `value` is unset while the saved team is not among `teams`.
export default function GodAutoJoinTeamPick({
  value,
  teams,
  label,
  disabled,
  onChange,
}: {
  value: JoinTarget | undefined;
  teams: JoinTarget[];
  label: string;
  disabled: boolean;
  onChange: (team: JoinTarget) => void;
}) {
  const t = useTranslations('common');
  const workspaces = new Map<number, JoinTarget[]>();
  for (const team of teams) {
    workspaces.set(team.workspaceId, [...(workspaces.get(team.workspaceId) ?? []), team]);
  }

  return (
    <PopoverPick
      collapsible
      align="end"
      contentClassName="w-72"
      trigger={
        <PickField aria-label={label} disabled={disabled} className="w-40 shrink-0 sm:w-64">
          {value && (
            <>
              <TeamMark name={value.name} image={value.image} small />
              <span dir="auto" className="truncate">
                {value.name} <span className="text-muted-foreground">· {value.workspaceName}</span>
              </span>
            </>
          )}
        </PickField>
      }
      inputPlaceholder={t('findTeam')}
      emptyText={t('nothingFound')}
      groups={[...workspaces.values()].map((workspace) => ({
        heading: workspace[0].workspaceName,
        items: workspace.map((team) => ({
          key: String(team.id),
          search: `${team.name} ${team.workspaceName}`,
          icon: <TeamMark name={team.name} image={team.image} small />,
          label: team.name,
          selected: team.id === value?.id,
          onSelect: () => onChange(team),
        })),
      }))}
    />
  );
}
