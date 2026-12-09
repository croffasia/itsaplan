import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentCreateTeam } from '@/hooks/useAgentCreateTeams';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import AgentCreateTeamMenu from './AgentCreateTeamMenu';

// Creates an agent in one of `teams`: at once where there is one, else in the team picked
// from its menu.
export default function AgentCreateButton({
  teams,
  onCreate,
  align = 'end',
}: {
  teams: AgentCreateTeam[];
  onCreate: (teamId: number) => void;
  align?: 'center' | 'end';
}) {
  const t = useTranslations('aiChat');
  const [open, setOpen] = useState(false);
  const single = teams.length === 1;
  const button = (
    <Button size="sm" onClick={single ? () => onCreate(teams[0].id) : undefined}>
      <Plus />
      {t('createAgent')}
    </Button>
  );

  if (single) return button;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent align={align} className="w-75 p-0">
        <AgentCreateTeamMenu
          teams={teams}
          onPick={(teamId) => {
            setOpen(false);
            onCreate(teamId);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
