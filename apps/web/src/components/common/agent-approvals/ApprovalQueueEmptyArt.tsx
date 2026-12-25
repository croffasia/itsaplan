import { Bot, Check, UserRound } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// An agent's action that passes a person before it is done.
const STEPS = [
  { icon: Bot, cx: 35 },
  { icon: Check, cx: 157 },
];

export default function ApprovalQueueEmptyArt() {
  return (
    <>
      <path className="fill-none stroke-muted-foreground/50" d="M49.5 44H73.5M118.5 44H142.5" />
      {STEPS.map(({ icon, cx }) => (
        <g key={cx}>
          <rect
            className="fill-card stroke-muted-foreground/40"
            x={cx - 14.5}
            y="29.5"
            width="29"
            height="29"
            rx="8"
          />
          <EmptyArtIcon icon={icon} cx={cx} cy={44} size={15} />
        </g>
      ))}
      <rect className="fill-primary" x="73.5" y="21.5" width="45" height="45" rx="12" />
      <EmptyArtIcon
        icon={UserRound}
        cx={96}
        cy={44}
        size={22}
        className="text-primary-foreground"
      />
    </>
  );
}
