import type { NoteSticker } from '@/lib/api/endpoints/noteBoards';

// Leading heading, bullet or task-list marker, stripped from a body line promoted to the
// issue title.
const LINE_MARKER = /^(#{1,6}|[-*+](\s+\[[ xX]\])?)\s+/;

// A sticky note mapped onto the title and description of a new issue. Both sides
// store markdown, so the body carries over as it is, checklist marks included. A
// note with no title falls back to its first body line, which then leaves the
// description.
export function stickerToIssue(sticker: NoteSticker): { title: string; description: string } {
  const title = sticker.title.trim();
  const body = sticker.body.trim();
  if (title) return { title, description: body };

  const [firstLine, ...rest] = body.split('\n');
  return {
    title: firstLine.trim().replace(LINE_MARKER, ''),
    description: rest.join('\n').trim(),
  };
}
