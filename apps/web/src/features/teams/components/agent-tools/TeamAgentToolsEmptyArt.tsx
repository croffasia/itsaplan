import { Fragment } from 'react';
import { Globe, Mail, Table2 } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

const ROWS = [
  { icon: Mail, y: 6, width: 34 },
  { icon: Globe, y: 60, width: 26 },
];

// Tools as rows with a switch, one of them turned on.
export default function TeamAgentToolsEmptyArt() {
  return (
    <>
      {ROWS.map(({ icon, y, width }) => (
        <Fragment key={y}>
          <rect
            className="fill-card stroke-muted-foreground/40"
            x="42.5"
            y={y + 0.5}
            width="107"
            height="21"
            rx="6.5"
          />
          <EmptyArtIcon icon={icon} cx={56} cy={y + 11} size={12} />
          <path
            className="stroke-muted-foreground/40"
            strokeWidth="3"
            strokeLinecap="round"
            d={`M70 ${y + 11}H${70 + width}`}
          />
          <rect
            className="fill-none stroke-muted-foreground/40"
            x="124.5"
            y={y + 6.5}
            width="16"
            height="9"
            rx="4.5"
          />
          <circle className="fill-muted-foreground/60" cx="129" cy={y + 11} r="2.5" />
        </Fragment>
      ))}
      <rect className="fill-primary" x="34" y="31" width="124" height="26" rx="8" />
      <EmptyArtIcon icon={Table2} cx={50} cy={44} className="text-primary-foreground" />
      <path
        className="stroke-primary-foreground/50"
        strokeWidth="3"
        strokeLinecap="round"
        d="M66 44H108"
      />
      <rect className="fill-primary-foreground" x="129" y="38.5" width="19" height="11" rx="5.5" />
      <circle className="fill-primary" cx="142.5" cy="44" r="3.5" />
    </>
  );
}
