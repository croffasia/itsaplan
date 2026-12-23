import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { matchWords } from '@/utils/filterFields';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import TeamMark from './TeamMark';

export interface TeamChoice {
  id: number;
  name: string;
  image: string | null;
}

// The teams to create something in, under `heading`, with a search. With `onCreateTeam` a new team
// is offered below them.
export default function TeamPickMenu({
  teams,
  heading,
  onPick,
  onCreateTeam,
}: {
  teams: TeamChoice[];
  heading: string;
  onPick: (teamId: number) => void;
  onCreateTeam?: () => void;
}) {
  const t = useTranslations('common');
  const tNav = useTranslations('nav');

  return (
    <Command filter={matchWords}>
      <CommandInput autoFocus placeholder={t('findTeam')} aria-label={t('findTeam')} />
      {/* Only the teams scroll, so New team stays in view; it is inside the list for the arrow keys
          to reach it. */}
      <CommandList className="max-h-none overflow-visible">
        <div className="max-h-75 scroll-py-1 overflow-y-auto">
          <CommandEmpty>{t('nothingFound')}</CommandEmpty>
          <CommandGroup heading={heading}>
            {teams.map((team) => (
              <CommandItem
                key={team.id}
                value={`team:${team.id}`}
                keywords={[team.name]}
                onSelect={() => onPick(team.id)}
                className="h-9"
              >
                <TeamMark name={team.name} image={team.image} small />
                <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
                  {team.name}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </div>
        {onCreateTeam && (
          <>
            <CommandSeparator />
            <CommandGroup forceMount>
              <CommandItem forceMount value="create" onSelect={onCreateTeam} className="h-9">
                <Plus className="text-muted-foreground" />
                {tNav('newTeam')}
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </Command>
  );
}
