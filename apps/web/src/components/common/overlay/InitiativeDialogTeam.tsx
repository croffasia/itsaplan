import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { LeadTeam } from '@/hooks/useInitiativeLeadTeams';
import InitiativeTeamPick from '@/components/common/fields/InitiativeTeamPick';
import DialogPlaceButton, { PLACE_LIST_CLASS } from './DialogPlaceButton';
import DialogPlaceName from './DialogPlaceName';

// The lead team of an initiative in the dialog's header, a menu of `teams` and, when `global`,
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
  const name = value ? (
    <DialogPlaceName team={value} />
  ) : (
    <span className="flex min-w-0 items-center gap-2">
      <Globe className="size-4 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden />
      <span className="truncate">{t('global.chip')}</span>
    </span>
  );
  if (choices < 2) return name;

  return (
    <InitiativeTeamPick
      value={value}
      teams={teams}
      global={global}
      onChange={onChange}
      contentClassName={PLACE_LIST_CLASS}
      trigger={<DialogPlaceButton label={t('team.label')}>{name}</DialogPlaceButton>}
    />
  );
}
