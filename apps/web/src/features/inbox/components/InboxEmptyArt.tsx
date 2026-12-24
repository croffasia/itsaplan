import { Fragment } from 'react';
import { AtSign, CircleDot, SmilePlus, UserRound } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// An assignment, a reaction and a status change, under the icons of their rows in the list.
const CARDS = [
  { icon: UserRound, x: 15, y: 28 },
  { icon: SmilePlus, x: 99, y: 24 },
  { icon: CircleDot, x: 141, y: 32 },
];

// The notifications an inbox gets, as cards. The mention stands out.
export default function InboxEmptyArt() {
  return (
    <>
      {CARDS.map(({ icon, x, y }) => (
        <Fragment key={x}>
          <rect
            className="fill-card stroke-muted-foreground/40"
            x={x + 0.5}
            y={y + 0.5}
            width="35"
            height="47"
            rx="8.5"
          />
          <EmptyArtIcon icon={icon} cx={x + 18} cy={y + 18} size={16} />
          <rect
            className="fill-muted-foreground/60"
            x={x + 10}
            y={y + 34}
            width="16"
            height="4"
            rx="2"
          />
        </Fragment>
      ))}
      <rect className="fill-primary" x="57" y="18" width="36" height="48" rx="9" />
      <EmptyArtIcon icon={AtSign} cx={75} cy={36} size={16} className="text-primary-foreground" />
      <rect className="fill-primary-foreground/50" x="67" y="52" width="16" height="4" rx="2" />
    </>
  );
}
