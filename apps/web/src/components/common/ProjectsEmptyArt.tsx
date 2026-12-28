import { Fragment } from 'react';
import { Box, CirclePlay, Copy, File, Navigation2, StickyNote } from 'lucide-react';
import EmptyArtIcon from './EmptyArtIcon';

// Issues, cycles, initiatives, Docs and Notes, under their icons in the project's menu.
const SECTIONS = [
  { icon: Copy, cx: 20 },
  { icon: CirclePlay, cx: 58 },
  { icon: Navigation2, cx: 96 },
  { icon: File, cx: 134 },
  { icon: StickyNote, cx: 172 },
];

// A project and what it holds.
export default function ProjectsEmptyArt() {
  return (
    <>
      <path
        className="fill-none stroke-muted-foreground/60"
        d="M96 32V60M20 60V52A6 6 0 0 1 26 46H166A6 6 0 0 1 172 52V60M58 46V60M134 46V60"
      />
      <rect className="fill-card stroke-border" x="53.5" y="2.5" width="85" height="30" rx="8" />
      <rect className="fill-primary" x="58" y="7" width="21" height="21" rx="5" />
      <EmptyArtIcon icon={Box} cx={68.5} cy={17.5} className="text-primary-foreground" />
      <rect className="fill-muted-foreground/75" x="87" y="15" width="40" height="5" rx="2.5" />
      {SECTIONS.map(({ icon, cx }) => (
        <Fragment key={cx}>
          <rect
            className="fill-card stroke-muted-foreground/40"
            x={cx - 12.5}
            y="60.5"
            width="25"
            height="25"
            rx="7"
          />
          <EmptyArtIcon icon={icon} cx={cx} cy={73} />
        </Fragment>
      ))}
    </>
  );
}
