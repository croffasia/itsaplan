import type { ReactNode } from 'react';
import Avatar from '@/components/common/Avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const SHOWN = 4;

// People as overlapping avatars, each named in a tooltip, the ones past the fourth
// counted as +N.
export default function AvatarStack({
  people,
  tooltip = (person) => person.name,
}: {
  people: { userId: string; name: string; image?: string | null }[];
  tooltip?: (person: { userId: string; name: string }) => ReactNode;
}) {
  return (
    <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
      {people.slice(0, SHOWN).map((person) => (
        <Tooltip key={person.userId}>
          <TooltipTrigger asChild>
            <Avatar
              name={person.name}
              image={person.image}
              className="size-5 ring-2 ring-card transition-transform hover:z-10 hover:scale-110"
            />
          </TooltipTrigger>
          <TooltipContent>{tooltip(person)}</TooltipContent>
        </Tooltip>
      ))}
      {people.length > SHOWN && (
        <span className="relative z-10 flex size-5 items-center justify-center rounded-full bg-muted text-[10px] ring-2 ring-card">
          +{people.length - SHOWN}
        </span>
      )}
    </span>
  );
}
