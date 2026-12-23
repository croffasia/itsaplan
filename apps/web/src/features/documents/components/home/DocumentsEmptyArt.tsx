import { CircleDot, File, MessageSquare } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// A page with an issue linked to it and a comment on it.
export default function DocumentsEmptyArt() {
  return (
    <>
      <path
        className="fill-none stroke-muted-foreground/50"
        strokeDasharray="3 3"
        d="M42 56.5H66M126 31.5H150"
      />
      <rect
        className="fill-card stroke-muted-foreground/40"
        x="66.5"
        y="4.5"
        width="59"
        height="79"
        rx="8.5"
      />
      <rect className="fill-primary" x="76" y="14" width="19" height="19" rx="5" />
      <EmptyArtIcon icon={File} cx={85.5} cy={23.5} size={12} className="text-primary-foreground" />
      <path
        className="stroke-muted-foreground/40"
        strokeWidth="3"
        strokeLinecap="round"
        d="M77.5 44.5H114.5M77.5 53.5H108.5M77.5 62.5H112.5M77.5 71.5H97.5"
      />
      <rect
        className="fill-card stroke-muted-foreground/40"
        x="17.5"
        y="44.5"
        width="24"
        height="24"
        rx="7"
      />
      <EmptyArtIcon icon={CircleDot} cx={29.5} cy={56.5} />
      <rect
        className="fill-card stroke-muted-foreground/40"
        x="150.5"
        y="19.5"
        width="24"
        height="24"
        rx="7"
      />
      <EmptyArtIcon icon={MessageSquare} cx={162.5} cy={31.5} />
    </>
  );
}
