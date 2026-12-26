import type { ReactNode } from 'react';
import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { LeadTeam } from '@/hooks/useInitiativeLeadTeams';
import TeamMark from '@/components/common/TeamMark';
import PopoverPick from './PopoverPick';

// Picks an initiative's lead team out of `teams`, or none for a global one when `global`.
// The trigger shows the value; with one choice it shows it without opening.
export default function InitiativeTeamPick({
  value,
  teams,
  global,
  onChange,
  trigger,
  readOnly,
  contentClassName = 'w-80',
}: {
  value: LeadTeam | null;
  teams: LeadTeam[];
  global: boolean;
  onChange: (team: LeadTeam | null) => void;
  trigger: ReactNode;
  readOnly?: boolean;
  contentClassName?: string;
}) {
  const t = useTranslations('initiatives');
  if (readOnly || teams.length + (global ? 1 : 0) < 2) return trigger;

  return (
    <PopoverPick
      trigger={trigger}
      inputPlaceholder={t('team.find')}
      emptyText={t('team.empty')}
      contentClassName={contentClassName}
      footer={t('team.hint')}
      items={[
        ...(global
          ? [
              {
                key: 'global',
                search: t('global.chip'),
                icon: <Globe className="text-sky-600 dark:text-sky-300" />,
                label: t('global.chip'),
                trailing: (
                  <span className="text-xs text-muted-foreground">{t('team.globalHint')}</span>
                ),
                tooltip: t('team.globalTooltip'),
                selected: value == null,
                onSelect: () => onChange(null),
              },
            ]
          : []),
        ...teams.map((team) => ({
          key: String(team.id),
          search: team.name,
          icon: <TeamMark name={team.name} image={team.image} small />,
          label: team.name,
          selected: value?.id === team.id,
          onSelect: () => onChange(team),
        })),
      ]}
    />
  );
}
