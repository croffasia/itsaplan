import { Bot, Check, Clock } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// Runs over time: one done, one at work, one that waits.
export default function RunnerQueueEmptyArt() {
  return (
    <>
      <path
        className="stroke-muted-foreground/40"
        strokeDasharray="2 4"
        strokeLinecap="round"
        d="M40 4V84M96 4V84M152 4V84"
      />
      <rect
        className="fill-card stroke-muted-foreground/40"
        x="16.5"
        y="7.5"
        width="71"
        height="19"
        rx="6"
      />
      <EmptyArtIcon icon={Check} cx={28} cy={17} size={12} />
      <rect
        className="fill-card stroke-muted-foreground/60"
        strokeDasharray="3 3"
        x="118.5"
        y="61.5"
        width="57"
        height="19"
        rx="6"
      />
      <EmptyArtIcon icon={Clock} cx={130} cy={71} size={12} />
      <rect className="fill-primary" x="56" y="32" width="92" height="24" rx="7.5" />
      <EmptyArtIcon icon={Bot} cx={71} cy={44} size={15} className="text-primary-foreground" />
      <g strokeWidth="3" strokeLinecap="round">
        <path className="stroke-muted-foreground/40" d="M40 17H74M142 71H160" />
        <path className="stroke-primary-foreground/50" d="M86 44H128" />
      </g>
    </>
  );
}
