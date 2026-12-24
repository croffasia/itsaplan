import { useState } from 'react';
import { Plus } from 'lucide-react';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import PlusButton from './PlusButton';
import TeamPickMenu, { type TeamChoice } from './TeamPickMenu';

// Creates something in one of `teams`: at once where there is one, else in the team picked from its
// menu under `heading`. The `sidebar` and `page` variants are the plus alone, in a sidebar head,
// with `hint` in its tooltip, and in a page header. With `onCreateTeam` the menu also offers a new
// team, so it opens for one team too; with no teams the button creates the team at once. It may
// stand in a form, which it does not submit.
export default function TeamCreateButton({
  teams,
  label,
  hint,
  heading,
  onCreate,
  onCreateTeam,
  align = 'end',
  variant = 'text',
}: {
  teams: TeamChoice[];
  label: string;
  hint?: string;
  heading: string;
  onCreate: (teamId: number) => void;
  onCreateTeam?: () => void;
  align?: 'center' | 'end';
  variant?: 'text' | 'sidebar' | 'page';
}) {
  const [open, setOpen] = useState(false);
  let create: (() => void) | undefined;
  if (teams.length === 0) create = onCreateTeam;
  else if (teams.length === 1 && !onCreateTeam) create = () => onCreate(teams[0].id);
  const button = {
    text: (
      <Button type="button" size="sm" onClick={create}>
        <Plus />
        {label}
      </Button>
    ),
    sidebar: <PlusButton label={label} hint={hint} onClick={create} />,
    page: <PageCreateButton label={label} onClick={create} />,
  }[variant];

  if (create) return button;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent align={align} className="w-75 p-0">
        <TeamPickMenu
          teams={teams}
          heading={heading}
          onPick={(teamId) => {
            setOpen(false);
            onCreate(teamId);
          }}
          onCreateTeam={
            onCreateTeam &&
            (() => {
              setOpen(false);
              onCreateTeam();
            })
          }
        />
      </PopoverContent>
    </Popover>
  );
}
