import { useTranslations } from 'next-intl';
import { matchWords } from '@/utils/filterFields';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import TeamMark from './TeamMark';

export interface TeamChoice {
  id: number;
  name: string;
  image: string | null;
  // Set where the teams come from several workspaces: team names repeat across them.
  workspaceName?: string | null;
}

// The teams to create something in, under `heading`, each with its workspace, with a search.
export default function TeamPickMenu({
  teams,
  heading,
  onPick,
}: {
  teams: TeamChoice[];
  heading: string;
  onPick: (teamId: number) => void;
}) {
  const t = useTranslations('common');

  return (
    <Command filter={matchWords}>
      <CommandInput autoFocus placeholder={t('findTeam')} aria-label={t('findTeam')} />
      <CommandList className="max-h-75">
        <CommandEmpty>{t('nothingFound')}</CommandEmpty>
        <CommandGroup heading={heading}>
          {teams.map((team) => (
            <CommandItem
              key={team.id}
              value={`team:${team.id}`}
              keywords={[team.name, team.workspaceName ?? '']}
              onSelect={() => onPick(team.id)}
              className="h-9"
            >
              <TeamMark name={team.name} image={team.image} small />
              <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
                {team.name}
              </span>
              {team.workspaceName && (
                <span dir="auto" className="truncate text-xs text-muted-foreground">
                  {team.workspaceName}
                </span>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
