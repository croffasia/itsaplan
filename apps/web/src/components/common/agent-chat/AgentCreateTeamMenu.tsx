import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentCreateTeam } from '@/hooks/useAgentCreateTeams';
import { matchWords } from '@/utils/filterFields';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

// The teams to create an agent in, each with its workspace, with a search.
export default function AgentCreateTeamMenu({
  teams,
  onPick,
}: {
  teams: AgentCreateTeam[];
  onPick: (teamId: number) => void;
}) {
  const t = useTranslations('aiChat');
  const tCommon = useTranslations('common');

  return (
    <Command filter={matchWords}>
      <CommandInput autoFocus placeholder={t('findTeam')} aria-label={t('findTeam')} />
      <CommandList className="max-h-75">
        <CommandEmpty>{tCommon('nothingFound')}</CommandEmpty>
        <CommandGroup heading={t('createIn')}>
          {teams.map((team) => (
            <CommandItem
              key={team.id}
              value={`team:${team.id}`}
              keywords={[team.name, team.workspaceName ?? '']}
              onSelect={() => onPick(team.id)}
              className="h-9"
            >
              <Users className="text-muted-foreground" />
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
