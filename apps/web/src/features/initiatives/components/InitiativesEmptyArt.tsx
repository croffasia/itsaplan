import { CircleCheck, CircleDot, Navigation2 } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// The issues of an initiative as steps up to its goal, the last ones not made yet.
export default function InitiativesEmptyArt() {
  return (
    <>
      <path
        className="fill-none stroke-muted-foreground/50"
        d="M10 72.5H20M40 72.5H48.5A5 5 0 0 0 53.5 67.5V59.5A5 5 0 0 1 58.5 54.5H66M86 54.5H92.5A5 5 0 0 0 97.5 49.5V41.5A5 5 0 0 1 102.5 36.5H110"
      />
      <path
        className="fill-none stroke-muted-foreground/50"
        strokeDasharray="3 3"
        d="M130 36.5H136.5A5 5 0 0 0 141.5 31.5V25.5A5 5 0 0 1 146.5 20.5H152"
      />
      <EmptyArtIcon icon={CircleCheck} cx={30} cy={72.5} className="text-muted-foreground" />
      <EmptyArtIcon icon={CircleCheck} cx={76} cy={54.5} className="text-muted-foreground" />
      <EmptyArtIcon icon={CircleDot} cx={120} cy={36.5} />
      <rect className="fill-primary" x="154" y="6" width="29" height="29" rx="8" />
      <EmptyArtIcon
        icon={Navigation2}
        cx={168.5}
        cy={20.5}
        size={16}
        className="text-primary-foreground"
      />
    </>
  );
}
