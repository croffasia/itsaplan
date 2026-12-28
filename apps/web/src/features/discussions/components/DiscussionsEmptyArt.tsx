import { Bot, CircleDot, UserRound } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// A comment on an issue and the agent's answer to it, as a chat.
export default function DiscussionsEmptyArt() {
  return (
    <>
      <g className="fill-card stroke-muted-foreground/40">
        <circle cx="29" cy="33" r="9.5" />
        <circle cx="163" cy="70.5" r="9.5" />
        <path d="M53 6.5H120A8.5 8.5 0 0 1 128.5 15V34A8.5 8.5 0 0 1 120 42.5H47A2.5 2.5 0 0 1 44.5 40V15A8.5 8.5 0 0 1 53 6.5Z" />
      </g>
      <EmptyArtIcon icon={UserRound} cx={29} cy={33} size={11} />
      <EmptyArtIcon icon={Bot} cx={163} cy={70.5} size={11} />
      <EmptyArtIcon icon={CircleDot} cx={59} cy={18.5} size={12} />
      <path
        className="stroke-muted-foreground/40"
        strokeWidth="3"
        strokeLinecap="round"
        d="M71.5 18.5H100.5M54.5 31H114.5"
      />
      <path
        className="fill-primary"
        d="M86 52H138A8 8 0 0 1 146 60V77.5A2.5 2.5 0 0 1 143.5 80H86A8 8 0 0 1 78 72V60A8 8 0 0 1 86 52Z"
      />
      <path
        className="stroke-primary-foreground/50"
        strokeWidth="3"
        strokeLinecap="round"
        d="M89.5 61.5H134.5M89.5 70.5H116.5"
      />
    </>
  );
}
