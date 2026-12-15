import { Globe, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { useInitiativeLeadTeams, type LeadTeam } from '@/hooks/useInitiativeLeadTeams';
import { Pill } from '@/components/common/fields/Pill';
import { PillNameContext } from '@/context/pillName';
import InitiativeTeamPick from '@/components/common/fields/InitiativeTeamPick';
import TeamMark from '@/components/common/TeamMark';

// The lead team of an initiative as a pill, changed in place by whoever may create
// initiatives for the new team.
export default function InitiativeTeamPill({
  initiative,
  onChange,
}: {
  initiative: Initiative;
  onChange: (teamId: number | null) => void;
}) {
  const t = useTranslations('initiatives');
  const value: LeadTeam | null = initiative.team;
  const { teams, global } = useInitiativeLeadTeams(initiative.workspaceId, value);

  return (
    <PillNameContext.Provider value={t('team.label')}>
      <InitiativeTeamPick
        value={value}
        teams={teams}
        global={global}
        readOnly={!initiative.editable}
        onChange={(team) => {
          if ((team?.id ?? null) !== initiative.teamId) onChange(team?.id ?? null);
        }}
        trigger={
          <Pill active aria-label={t('team.label')}>
            {value ? (
              <TeamMark
                name={value.name}
                image={value.image}
                icon={<Users />}
                className="size-3.5"
              />
            ) : (
              <Globe className="text-sky-600 dark:text-sky-300" />
            )}
            <span className="truncate" dir="auto">
              {value?.name ?? t('global.chip')}
            </span>
          </Pill>
        }
      />
    </PillNameContext.Provider>
  );
}
