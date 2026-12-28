import { Box, UserRound, Users } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

const FREE = 'text-muted-foreground/60';

// A team as a card: its people and its projects, each with a free place, between the places of the
// next teams.
export default function SidebarFirstTeamArt() {
  return (
    <>
      <g
        className="fill-none stroke-muted-foreground/60"
        strokeDasharray="3 3"
        strokeLinecap="round"
      >
        <rect x="4.5" y="18.5" width="55" height="55" rx="7" />
        <rect x="132.5" y="18.5" width="55" height="55" rx="7" />
      </g>
      <EmptyArtIcon icon={Users} cx={21.5} cy={46} className={FREE} />
      <EmptyArtIcon icon={Users} cx={170.5} cy={46} className={FREE} />
      <rect className="fill-card stroke-border" x="38.5" y="4.5" width="115" height="79" rx="8" />
      <EmptyArtIcon icon={Users} cx={55} cy={19} />
      <rect className="fill-muted-foreground/75" x="68" y="16.5" width="46" height="5" rx="2.5" />
      <path className="stroke-border" d="M39 32.5H153" />
      <circle className="fill-primary" cx="58" cy="58" r="10.5" />
      <rect
        className="fill-none stroke-muted-foreground/75"
        x="99"
        y="48"
        width="20"
        height="20"
        rx="5"
      />
      <g
        className="fill-none stroke-muted-foreground/60"
        strokeDasharray="3 3"
        strokeLinecap="round"
      >
        <circle cx="83" cy="58" r="10" />
        <rect x="124" y="48" width="20" height="20" rx="5" />
      </g>
      <EmptyArtIcon
        icon={UserRound}
        cx={58}
        cy={58}
        size={12}
        className="text-primary-foreground"
      />
      <EmptyArtIcon icon={UserRound} cx={83} cy={58} size={12} className={FREE} />
      <EmptyArtIcon icon={Box} cx={109} cy={58} size={12} />
      <EmptyArtIcon icon={Box} cx={134} cy={58} size={12} className={FREE} />
    </>
  );
}
