import { Fragment } from 'react';
import { CircleCheck, CircleDot, CirclePlay } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

const ROWS = [44, 59, 74];

// The issues of the cycle that is over and of the one that runs, all done but the last.
const DONE = [
  ...ROWS.map((cy) => ({ x: 6, cy })),
  ...ROWS.slice(0, 2).map((cy) => ({ x: 69, cy })),
];

// Three cycles in a row: one is over, one runs, and its unfinished issue moves to the next.
export default function CyclesEmptyArt() {
  return (
    <>
      <rect
        className="fill-card stroke-muted-foreground/40"
        x="4.5"
        y="8.5"
        width="55"
        height="21"
        rx="7"
      />
      <EmptyArtIcon icon={CircleCheck} cx={16} cy={19} size={12} />
      <rect className="fill-muted-foreground/60" x="27" y="17" width="24" height="4" rx="2" />

      <rect className="fill-primary" x="67" y="8" width="56" height="22" rx="7.5" />
      <EmptyArtIcon
        icon={CirclePlay}
        cx={79}
        cy={19}
        size={12}
        className="text-primary-foreground"
      />
      <rect className="fill-primary-foreground/50" x="90" y="17" width="24" height="4" rx="2" />

      <rect
        className="fill-none stroke-muted-foreground/60"
        strokeDasharray="3 3"
        x="132.5"
        y="8.5"
        width="55"
        height="21"
        rx="7"
      />
      <EmptyArtIcon
        icon={CirclePlay}
        cx={144}
        cy={19}
        size={12}
        className="text-muted-foreground"
      />
      <rect className="fill-muted-foreground/40" x="155" y="17" width="24" height="4" rx="2" />

      {DONE.map(({ x, cy }) => (
        <Fragment key={`${x}-${cy}`}>
          <EmptyArtIcon
            icon={CircleCheck}
            cx={x + 10}
            cy={cy}
            size={10}
            className="text-muted-foreground"
          />
          <rect
            className="fill-muted-foreground/40"
            x={x + 21}
            y={cy - 2}
            width="24"
            height="4"
            rx="2"
          />
        </Fragment>
      ))}

      <EmptyArtIcon icon={CircleDot} cx={79} cy={74} size={10} />
      <rect className="fill-foreground/70" x="90" y="72" width="24" height="4" rx="2" />
      <path
        className="fill-none stroke-muted-foreground"
        d="M118 74H122A5 5 0 0 0 127 69V49A5 5 0 0 1 132 44H135M132.5 41L135.5 44L132.5 47"
      />
      <EmptyArtIcon icon={CircleDot} cx={144} cy={44} size={10} />
      <rect className="fill-foreground/70" x="155" y="42" width="24" height="4" rx="2" />
    </>
  );
}
