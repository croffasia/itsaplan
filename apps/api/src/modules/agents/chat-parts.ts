import { TOOL_TEXT_LIMIT, type ChatPart } from './model';

// Building the parts of one chat message, shared by both kinds of agent: an internal
// agent's are read from the runtime's memory, an external agent's from the events its
// runner reported.

// The arguments of a Mastra tool call as the chat shows them, without the runtime's own
// metadata, which the agent never wrote and the chat has nothing to do with.
export function toolArgsText(args: unknown): string | undefined {
  if (!args || typeof args !== 'object') return toolText(args);
  const rest = { ...(args as Record<string, unknown>) };
  delete rest.__mastraMetadata;
  return Object.keys(rest).length > 0 ? toolText(rest) : undefined;
}

// A call's arguments or result as the chat shows them: a string as it is, anything
// else as JSON, and nothing at all when the agent reported none.
export function toolText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text) return undefined;
  return headAndTail(text, TOOL_TEXT_LIMIT);
}

// The start and the end of an outsized call: arguments open with what the tool was asked,
// a result ends with how it went. The runner's `cut.ts` cuts the same way.
function headAndTail(text: string, limit: number): string {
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
  return `…[${cut} characters cut]…`;
}

// Half of a surrogate pair is not valid Unicode.
function splitsSurrogatePair(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
}

// Adds text to the parts built so far, extending the last one when it is text: the
// stream arrives in chunks, and only a tool call between them starts a new part.
export function appendTextPart(parts: ChatPart[], text: string): void {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last?.type === 'text') last.text += text;
  else parts.push({ type: 'text', text });
}
