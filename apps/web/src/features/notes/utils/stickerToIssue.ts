import type { NoteSticker } from '@/lib/api/endpoints/noteBoards';
import { ISSUE_TITLE_MAX, shortIssueTitle } from '@/utils/issueTitle';

// Leading heading, bullet or task-list marker, stripped from a body line promoted to the
// issue title.
const LINE_MARKER = /^(#{1,6}|[-*+](\s+\[[ xX]\])?)\s+/;

// A sticky note mapped onto the title and description of a new issue. Both sides
// store markdown, so the body carries over as it is, checklist marks included. A
// note with no title falls back to its first body line, which then leaves the
// description. A title longer than an issue allows is shortened and stays in full in
// the description.
export function stickerToIssue(sticker: NoteSticker): { title: string; description: string } {
  const noteTitle = sticker.title.trim();
  const body = sticker.body.trim();
  const [firstLine, ...rest] = body.split('\n');
  const title = noteTitle || firstLine.trim().replace(LINE_MARKER, '');

  if (title.length > ISSUE_TITLE_MAX) {
    return {
      title: shortIssueTitle(title),
      description: noteTitle ? `${noteTitle}\n\n${body}`.trim() : body,
    };
  }
  return { title, description: noteTitle ? body : rest.join('\n').trim() };
}
