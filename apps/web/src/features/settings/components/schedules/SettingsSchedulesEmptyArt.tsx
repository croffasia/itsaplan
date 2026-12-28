import { Fragment } from 'react';
import { Bot, Check, Clock, type LucideIcon } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

const MUTED = 'text-muted-foreground';

const DAYS: { x: number; icon: LucideIcon; className?: string }[] = [
  { x: 6.5, icon: Check },
  { x: 43.5, icon: Check },
  { x: 121.5, icon: Bot, className: MUTED },
  { x: 158.5, icon: Bot, className: MUTED },
];

// A week of an agent that starts on its own each day: two runs are done, one is due now and two
// are ahead.
export default function SettingsSchedulesEmptyArt() {
  return (
    <>
      {DAYS.map(({ x, icon, className }) => (
        <Fragment key={x}>
          <rect
            className="fill-card stroke-muted-foreground/40"
            x={x}
            y="25.5"
            width="27"
            height="40"
            rx="7"
          />
          <path
            className="stroke-muted-foreground/40"
            strokeWidth="3"
            strokeLinecap="round"
            d={`M${x + 8.5} 34.5h10`}
          />
          <EmptyArtIcon icon={icon} cx={x + 13.5} cy={51} className={className} />
        </Fragment>
      ))}
      <rect className="fill-primary" x="78" y="17" width="36" height="57" rx="9" />
      <path
        className="stroke-primary-foreground/50"
        strokeWidth="3"
        strokeLinecap="round"
        d="M89 29.5h14"
      />
      <EmptyArtIcon icon={Bot} cx={96} cy={51} size={20} className="text-primary-foreground" />
      <circle className="fill-card stroke-muted-foreground/60" cx="114" cy="17" r="10.5" />
      <EmptyArtIcon icon={Clock} cx={114} cy={17} size={13} />
    </>
  );
}
