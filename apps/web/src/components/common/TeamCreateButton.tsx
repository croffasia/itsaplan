import { useState, type ReactElement } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import TeamPickMenu, { type TeamChoice } from './TeamPickMenu';

// Creates something in one of `teams`: at once where there is one, else in the team picked from
// its menu under `heading`. `compact` shows the plus alone, as in a sidebar head; `trigger`
// replaces the button, such as with a sidebar row.
export default function TeamCreateButton({
  teams,
  label,
  heading,
  onCreate,
  align = 'end',
  compact = false,
  trigger,
}: {
  teams: TeamChoice[];
  label: string;
  heading: string;
  onCreate: (teamId: number) => void;
  align?: 'start' | 'center' | 'end';
  compact?: boolean;
  trigger?: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const single = teams.length === 1;
  const create = single ? () => onCreate(teams[0].id) : undefined;
  let button: ReactElement;
  if (trigger) {
    button = <Slot onClick={create}>{trigger}</Slot>;
  } else if (compact) {
    button = (
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={label}
        title={label}
        className="text-muted-foreground"
        onClick={create}
      >
        <Plus className="size-4" />
      </Button>
    );
  } else {
    button = (
      <Button size="sm" onClick={create}>
        <Plus />
        {label}
      </Button>
    );
  }

  if (single) return button;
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
        />
      </PopoverContent>
    </Popover>
  );
}
