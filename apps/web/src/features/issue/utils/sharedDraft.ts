import { ISSUE_TITLE_MAX } from '@/utils/issueTitle';

// The longest issue description the api accepts.
export const DESCRIPTION_LIMIT = 50_000;

const WEB_LINK = /^https?:\/\/[^\s<>"`]+$/i;

function webLink(value: string) {
  return WEB_LINK.test(value) && URL.canParse(value);
}

// Without the punctuation after the link, and without a closing bracket it did not open.
const LINK =
  /(?<![a-z\d])(?:https?|ftp):\/\/(?:[^\s<>"`\\()[\]]|\[[^\s<>"`\\[\]]*\]|\([^\s<>"`\\()[\]]*\))+(?<![.,:;!?'*])/;
const HANDLES = /(?<![\w@.-])@[\w@.-]+/;
// Escapes ~ _ & # only where Markdown reads them: an escape cuts a link written without https://.
const MARKUP = /[\\`*[\]|<>]|~(?=~)|(?<![a-z\d/?&=])_|_(?![a-z\d])|&(?=#|\w+;)|(?<!\S)#/;
const SPECIAL = new RegExp([LINK, HANDLES, MARKUP].map(({ source }) => source).join('|'), 'gi');

// A share is plain text. The issue editor interprets HTML and Markdown, and a
// mention in the description can notify someone when the issue is created.
function literalText(text: string) {
  return (
    text
      // Several spaces at the start of a line or of a list item would open a code block.
      .replace(/(^|[ \t])[ \t]+/gm, '$1')
      .replace(SPECIAL, (part) => {
        if (part.startsWith('@')) return '`' + part + '`';
        if (part.length > 1) return `<${part}>`;
        if (part === '&') return '&amp;';
        if (part === '<') return '&lt;';
        if (part === '>') return '&gt;';
        return '\\' + part;
      })
      // A line of dashes or equals signs would make a heading or a table of the line above it.
      .replace(/^(?=(?:=+|:?-+:?)[ \t]*$)/gm, '\\')
  );
}

export function draftFromForm(form: FormData) {
  const field = (name: string) =>
    String(form.get(name) ?? '')
      .trim()
      .replace(/\r\n?/g, '\n');
  const title = field('title');
  const text = field('text');
  const url = field('url');
  const files = form.getAll('files').filter((file): file is File => typeof file !== 'string');
  // Android apps can send the link in text or even in the title.
  const parts = [text];
  const words = text.split(/\s+/);
  for (const link of new Set([url, title])) {
    if (webLink(link) && !words.includes(link)) parts.push(link);
  }
  // The share sheet allows a longer title than an issue. Keep the full text in the body.
  const heading = webLink(title) ? '' : title;
  if (heading.length > ISSUE_TITLE_MAX && heading !== text) parts.unshift(heading);
  const body = parts.filter(Boolean).join('\n\n');
  const subject =
    heading || (webLink(body) ? new URL(body).hostname : body.split('\n')[0]) || files[0]?.name;
  if (!subject) return null;
  const summary =
    heading && heading.length <= ISSUE_TITLE_MAX
      ? heading
      : Array.from(subject).slice(0, 120).join('');
  return { title: summary.replace(/\s+/g, ' '), description: literalText(body), files };
}

export async function readSharedDraft(id: string, cache: Pick<Cache, 'match' | 'delete'>) {
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id)) return null;
  const key = '/issue/share-target/' + id;
  const response = await cache.match(key);
  if (!response) return null;
  const expiry = Date.parse(response.headers.get('Expires') ?? '');
  if (!(expiry > Date.now())) {
    await cache.delete(key);
    return null;
  }
  const draft = draftFromForm(await response.formData());
  if (!draft || draft.description.length > DESCRIPTION_LIMIT) await cache.delete(key);
  if (!draft) return null;
  // Rendering can run twice. Only consume the draft on submission or explicit discard.
  return { ...draft, claim: () => cache.delete(key) };
}

export type SharedDraft = NonNullable<Awaited<ReturnType<typeof readSharedDraft>>>;
