import { CircleDot, StickyNote } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// Connected notes on the dots of a canvas, the last one turned into an issue.
export default function NotesEmptyArt() {
  return (
    <>
      <path
        className="stroke-muted-foreground/30"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="0 16"
        d="M8 4H184.1M8 20H184.1M8 36H184.1M8 52H184.1M8 68H184.1M8 84H184.1"
      />
      <path
        className="fill-none stroke-muted-foreground/50"
        d="M52.5 26C64 26 63 44.5 74.5 44.5M117.5 44.5C129 44.5 128 62 139.5 62"
      />
      <path
        className="fill-card stroke-muted-foreground/40"
        d="M17.5 8.5H45.5A7 7 0 0 1 52.5 15.5V33.5L42.5 43.5H17.5A7 7 0 0 1 10.5 36.5V15.5A7 7 0 0 1 17.5 8.5Z"
      />
      <path
        className="fill-none stroke-muted-foreground/40"
        d="M42.5 43.5V37.5A4 4 0 0 1 46.5 33.5H52.5"
      />
      <path
        className="fill-card stroke-muted-foreground/40"
        d="M82.5 21.5H109.5A8 8 0 0 1 117.5 29.5V55.5L105.5 67.5H82.5A8 8 0 0 1 74.5 59.5V29.5A8 8 0 0 1 82.5 21.5Z"
      />
      <path
        className="fill-none stroke-muted-foreground/40"
        d="M105.5 67.5V60.5A5 5 0 0 1 110.5 55.5H117.5"
      />
      <rect className="fill-primary" x="82" y="29" width="19" height="19" rx="5" />
      <EmptyArtIcon
        icon={StickyNote}
        cx={91.5}
        cy={38.5}
        size={12}
        className="text-primary-foreground"
      />
      <rect
        className="fill-card stroke-muted-foreground/40"
        x="139.5"
        y="49.5"
        width="42"
        height="25"
        rx="7"
      />
      <EmptyArtIcon icon={CircleDot} cx={152} cy={62} />
      <path
        className="stroke-muted-foreground/40"
        strokeWidth="3"
        strokeLinecap="round"
        d="M20.5 19.5H42.5M20.5 28H34.5M83.5 57.5H96.5M163.5 62H172.5"
      />
    </>
  );
}
