// Cuts that keep a text within a limit the server sets. None splits a surrogate pair: half
// of one is not valid Unicode, and Postgres refuses it in jsonb.

const MARK = '…';

// The end of a text, marked as cut. For what a command printed, which says at its end how
// the command finished.
export function tail(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let start = text.length - (limit - MARK.length);
  if (splitsSurrogatePair(text, start)) start += 1;
  return MARK + text.slice(start);
}

// The start and the end of a text, with the number of characters cut between them. A
// tool's arguments open with what it was asked, and its result ends with how it went.
export function headAndTail(text: string, limit: number): string {
  if (text.length <= limit) return text;
  // The real count is below the length of the text, so its mark is never longer than this one.
  const kept = limit - cutMark(text.length).length;
  let head = Math.floor(kept / 2);
  let start = text.length - (kept - head);
  if (splitsSurrogatePair(text, head)) head -= 1;
  if (splitsSurrogatePair(text, start)) start += 1;
  return text.slice(0, head) + cutMark(start - head) + text.slice(start);
}

function cutMark(cut: number): string {
  return `${MARK}[${cut} characters cut]${MARK}`;
}

export function splitsSurrogatePair(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
}
