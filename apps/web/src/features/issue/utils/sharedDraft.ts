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

// The share sheet supplies exact link boundaries. Punctuation can belong to the URL.
function sharedText(text: string, links: string[]) {
  if (!links.length) {
    // Android can send a bare link as text. Keep Markdown links and images literal.
    return webLink(text) && !text.includes('](') ? `<${text}>` : literalText(text);
  }
  let start = 0;
  let result = '';
  for (const { index } of text.matchAll(/(?<=^|[\s([<"'])https?:\/\//gi)) {
    if (index < start) continue;
    const link = links.find(
      (url) =>
        text.startsWith(url, index) &&
        /^[)\]>"'.,:;!?]*(?:\s|$)/.test(text.slice(index + url.length)),
    );
    if (!link) continue;
    result += literalText(text.slice(start, index)) + `<${link}>`;
    start = index + link.length;
  }
  return result + literalText(text.slice(start));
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
  const links = [...new Set([url, title].filter(webLink))];
  const heading = links.includes(title) ? '' : title;
  const parts = [sharedText(text, links)];
  // The share sheet allows a longer title than an issue. Keep the full text in the body.
  if (heading.length > 500 && heading !== text) parts.unshift(sharedText(heading, links));
  for (const link of links) {
    const address = `<${link}>`;
    if (!parts.some((part) => part.includes(address))) parts.push(address);
  }
  const subject = heading || text || links[0] || files[0]?.name;
  if (!subject) return null;
  const label = webLink(subject) ? new URL(subject).hostname : subject.split('\n')[0];
  const summary =
    heading && heading.length <= 500 ? heading : Array.from(label).slice(0, 120).join('');
  return {
    title: summary.replace(/\s+/g, ' '),
    description: parts.filter(Boolean).join('\n\n'),
    files,
  };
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
