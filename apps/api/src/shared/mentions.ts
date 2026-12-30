import { db, projectMember, user, aiAgent } from '@repo/db';
import { MENTION_RE } from '@repo/editor';
import { and, eq, inArray, sql } from 'drizzle-orm';

// Mentions in a comment, an issue description or a markdown custom field. A mention
// is written inline as @handle: a member's username, or an agent's project-scoped
// username. Resolving one gives the user ids the notification and agent-run fan-out
// work with.

// Markup an @ belongs to rather than addressing anyone: a fenced block, an inline
// span of code, a link or an image, and a bare URL. An escaped backtick or bracket
// opens none of them. The editor skips the same markup when it renders the chips, so
// what reads as a mention is what notifies.
// A span that fails to close stops at the next character that could open the same
// span ([ inside a link, < inside an autolink), so a text of unclosed openers is
// scanned once rather than once per opener.
const NOT_A_MENTION_RE =
  /\\[\\`[\]]|```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`]*`|!?\[(?:\\[\s\S]|[^[\]\\])*\]\((?:\\[\s\S]|[^)[\\])*\)|<[^<>\s]+>|(?<![a-z\d])(?:https?|ftp):\/\/\S+/gi;

// The longest page content the API accepts. A longer text, such as a very long agent prompt, is
// not scanned at all.
const MAX_MENTION_TEXT_LENGTH = 250_000;

// The distinct handles mentioned in the text, lowercased, in first-seen order.
// Usernames are issued case-insensitively, so the comparison is too.
export function parseMentionHandles(text: string): string[] {
  if (text.length > MAX_MENTION_TEXT_LENGTH) return [];
  const handles = new Set<string>();
  for (const match of text.replace(NOT_A_MENTION_RE, ' ').matchAll(MENTION_RE))
    handles.add(match[1].toLowerCase());
  return [...handles];
}

// The text with each mention rewritten by `rewrite`, and code, links and URLs as they are.
export function rewriteMentions(text: string, rewrite: (handle: string) => string): string {
  const mentions = (part: string) =>
    part.replace(MENTION_RE, (_mention, handle: string) => rewrite(handle));
  let out = '';
  let last = 0;
  for (const skipped of text.matchAll(NOT_A_MENTION_RE)) {
    out += mentions(text.slice(last, skipped.index)) + skipped[0];
    last = skipped.index + skipped[0].length;
  }
  return out + mentions(text.slice(last));
}

// The handles an edit added to a text. Editing a description must only reach the
// people the edit newly named, not everyone the text already mentioned.
export function addedMentionHandles(before: string, after: string): string[] {
  const had = new Set(parseMentionHandles(before));
  return parseMentionHandles(after).filter((handle) => !had.has(handle));
}

// Who the handles reach, kept apart because the two are used for different things:
// a member is notified, an agent is given a run.
export interface MentionedUsers {
  memberIds: string[];
  agentUserIds: string[];
}

// The user ids behind the given handles: the members of the project, or of any of the
// projects, addressed by their username, and its agents by theirs. A handle nobody there
// answers to is dropped, an agent of the team that does not work in such a project included —
// its handle reads as plain text here. A member and an agent cannot share a handle — the two
// are kept apart at the point either is named.
export async function resolveMentionHandles(
  projectIds: number | number[],
  handles: string[],
): Promise<MentionedUsers> {
  const ids = typeof projectIds === 'number' ? [projectIds] : projectIds;
  if (handles.length === 0 || ids.length === 0) return { memberIds: [], agentUserIds: [] };
  const [memberRows, agentRows] = await Promise.all([
    db
      .selectDistinct({ userId: projectMember.userId })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .where(
        and(inArray(projectMember.projectId, ids), inArray(sql`lower(${user.username})`, handles)),
      ),
    db
      .selectDistinct({ userId: aiAgent.userId })
      .from(aiAgent)
      .innerJoin(
        projectMember,
        and(eq(projectMember.userId, aiAgent.userId), inArray(projectMember.projectId, ids)),
      )
      .where(inArray(sql`lower(${aiAgent.username})`, handles)),
  ]);
  return {
    memberIds: memberRows.map((row) => row.userId),
    agentUserIds: agentRows.map((row) => row.userId),
  };
}
