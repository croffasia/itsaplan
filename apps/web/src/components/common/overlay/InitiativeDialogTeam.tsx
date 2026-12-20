import { ChevronDown, Globe, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { LeadTeam } from '@/hooks/useInitiativeLeadTeams';
import InitiativeTeamPick from '@/components/common/fields/InitiativeTeamPick';
import TeamMark from '@/components/common/TeamMark';

// The lead team of an initiative in the dialog's title, a menu of `teams` and, when `global`,
// none for a global initiative. With one choice it only names the team.
export default function InitiativeDialogTeam({
  value,
  teams,
  global,
  onChange,
}: {
  value: LeadTeam | null;
  teams: LeadTeam[];
  global: boolean;
  onChange: (team: LeadTeam | null) => void;
}) {
  const t = useTranslations('initiatives');
  const choices = teams.length + (global ? 1 : 0);
  const name = (
    <>
      {value ? (
        <TeamMark
          name={value.name}
          image={value.image}
          icon={<Users className="size-3.5 text-muted-foreground" aria-hidden />}
          className="size-3.5"
        />
      ) : (
        <Globe className="size-3.5 text-sky-600 dark:text-sky-300" aria-hidden />
      )}
      <span dir="auto" className="truncate">
        {value?.name ?? t('global.chip')}
      </span>
    </>
  );
  if (choices < 2) return <span className="flex items-center gap-1.5">{name}</span>;

  return (
    <InitiativeTeamPick
      value={value}
      teams={teams}
      global={global}
      onChange={onChange}
      trigger={
        <button
          type="button"
          aria-label={t('team.label')}
          className="flex max-w-56 items-center gap-1.5 outline-none focus-visible:underline"
        >
          {name}
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      }
    />
  );
}
