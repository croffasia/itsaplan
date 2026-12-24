import { Fragment } from 'react';
import { Bot, CircleDot, Clock, MessageSquare, Workflow } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

const WAYS = [
  { icon: CircleDot, x: 4.5, y: 8.5, line: 15 },
  { icon: MessageSquare, x: 4.5, y: 55.5, line: 10 },
  { icon: Clock, x: 135.5, y: 8.5, line: 10 },
  { icon: Workflow, x: 135.5, y: 55.5, line: 15 },
];

// An agent and the ways to work with it: an issue, a chat, a schedule and a workflow.
export default function AgentsEmptyArt() {
  return (
    <>
      <path
        className="fill-none stroke-muted-foreground/60"
        strokeDasharray="3 3"
        strokeLinecap="round"
        d="M57 20.5H60A6 6 0 0 1 66 26.5V61.5A6 6 0 0 1 60 67.5H57M66 44H74M135 20.5H132A6 6 0 0 0 126 26.5V61.5A6 6 0 0 0 132 67.5H135M126 44H118"
      />
      <rect className="fill-primary" x="75" y="23" width="42" height="42" rx="11" />
      <EmptyArtIcon icon={Bot} cx={96} cy={44} size={22} className="text-primary-foreground" />
      {WAYS.map(({ icon, x, y, line }) => (
        <Fragment key={`${x}-${y}`}>
          <rect
            className="fill-card stroke-muted-foreground/40"
            x={x}
            y={y}
            width="52"
            height="24"
            rx="7"
          />
          <EmptyArtIcon icon={icon} cx={x + 13.5} cy={y + 12} />
          <path
            className="stroke-muted-foreground/40"
            strokeWidth="3"
            strokeLinecap="round"
            d={`M${x + 26.5} ${y + 12}h${line}`}
          />
        </Fragment>
      ))}
    </>
  );
}
