import type { ApprovalSubjectCard } from '@/lib/api/endpoints/agentApprovals';
import { stickerTint } from '@/utils/stickerColors';

// A canvas with a note or two is drawn as if it were this large, so they do not fill the picture.
const MIN_WIDTH = 1600;
const MIN_HEIGHT = 480;
const MARGIN = 60;

// A small picture of a canvas, from its notes.
export default function ApprovalSubjectNotes({
  notes,
}: {
  notes: NonNullable<ApprovalSubjectCard['notes']>;
}) {
  const left = Math.min(...notes.map(([x]) => x));
  const top = Math.min(...notes.map(([, y]) => y));
  const right = Math.max(...notes.map(([x, , width]) => x + width));
  const bottom = Math.max(...notes.map(([, y, , height]) => y + height));
  const width = Math.max(right - left + MARGIN * 2, MIN_WIDTH);
  const height = Math.max(bottom - top + MARGIN * 2, MIN_HEIGHT);
  const x = (left + right - width) / 2;
  const y = (top + bottom - height) / 2;
  return (
    <svg
      viewBox={`${x} ${y} ${width} ${height}`}
      aria-hidden
      className="block h-36 w-full rounded-lg bg-background"
    >
      {notes.map(([noteX, noteY, noteWidth, noteHeight, color], at) => (
        <foreignObject key={at} x={noteX} y={noteY} width={noteWidth} height={noteHeight}>
          <div className="sticker-tint h-full rounded-[20px]" style={stickerTint(color)} />
        </foreignObject>
      ))}
    </svg>
  );
}
