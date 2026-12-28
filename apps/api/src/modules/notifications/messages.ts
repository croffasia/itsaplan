import type { DeliveryPayload } from '@repo/db';
import {
  escapeHtml,
  localeDirection,
  noticeMessage,
  type Locale,
  type NoticeMessage,
} from '@repo/mailer';

// A notification in the messengers, all in one shape: what happened, on what as the link, where it
// is, what a person wrote, what is left to do, and the button. A push has the first two and one line
// more.

interface Message extends NoticeMessage {
  url: string;
  place: string;
  link: string;
}

export function messageOf(
  template: string,
  locale: Locale,
  vars: Record<string, string>,
  url: string,
): Message {
  const notice = noticeMessage(template, locale, vars);
  const arrow = localeDirection(locale) === 'rtl' ? '←' : '→';
  return {
    ...notice,
    // Names and titles have no limit, and a channel refuses a message that is too long.
    head: excerptOf(notice.head),
    object: excerptOf(notice.object),
    url,
    place: excerptOf([notice.project, notice.detail].filter(Boolean).join(' · ')),
    link: `${notice.action} ${arrow}`,
  };
}

// A quote is cut to this many characters; the link opens the rest.
const EMAIL_QUOTE_MAX = 2000;
const QUOTE_MAX = 300;
const PUSH_QUOTE_MAX = 150;

export function excerptOf(written: string, max = QUOTE_MAX): string {
  const chars = [...written.trim()];
  return chars.length > max ? `${chars.slice(0, max).join('').trimEnd()}…` : chars.join('');
}

// Markdown as the words a reader sees: a link or an image is its text.
function plainOf(markdown: string): string {
  return markdown
    .replace(/^```.*\n?/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:#{1,6}|>)[ \t]+/gm, '')
    .replace(/(\*\*|~~|`)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\w*])([*_])(?=\S)([^*_\n]+)(?<=\S)\1(?![\w*])/g, '$2');
}

// What a person wrote, as a variable of an email. A message cuts it further. It is cut before the
// Markdown is read too, which takes long on a long text.
export function quoteOf(written: string | null | undefined): string {
  return excerptOf(plainOf(excerptOf(written ?? '', 2 * EMAIL_QUOTE_MAX)), EMAIL_QUOTE_MAX);
}

function paragraphs(...blocks: string[][]): string {
  return blocks
    .map((lines) => lines.filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n');
}

// The plain copy a row carries beside its marked one. The sender appends the URL to it once.
function plainText({ emoji, head, object, place, quote, note }: Message): string {
  return paragraphs([`${emoji} ${head}`.trim(), object, place], [excerptOf(quote)], [note]);
}

// Telegram takes an @handle for one of its own accounts and links it, so the handle is split. The
// @ of an email or a web address stays.
function escapeText(value: string): string {
  return escapeHtml(value).replace(/(?<![\w/.+=%-])@(?=\w)/g, '@\u200B');
}

export function telegramPayload(message: Message): DeliveryPayload {
  const { emoji, head, object, place, quote, action, link, note, url } = message;
  const linked = (label: string) => `<a href="${escapeHtml(url)}">${escapeText(label)}</a>`;
  const excerpt = excerptOf(quote);
  const body = paragraphs(
    [`${emoji} <b>${escapeText(head)}</b>`.trim()],
    [
      linked(object),
      escapeText(place),
      excerpt && `<blockquote>${escapeText(excerpt)}</blockquote>`,
    ],
    [escapeText(note)],
  );
  return {
    text: plainText(message),
    html: `${body}\n\n<b>${linked(link)}</b>`,
    url,
    button: { label: action, text: body },
  };
}

// Slack mrkdwn treats only these three as markup.
function escapeMrkdwn(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function quoted(excerpt: string, mark: string, escape: (value: string) => string): string {
  if (!excerpt) return '';
  return excerpt
    .split('\n')
    .map((line) => `${mark}${escape(line)}`)
    .join('\n');
}

// Without a button: Slack sends a click on one to the app too, which has to acknowledge it, and
// shows a warning beside the button when the app takes none, as one made by the setup guide.
export function slackPayload(message: Message): DeliveryPayload {
  const { emoji, head, object, place, quote, link, note, url } = message;
  const linked = (label: string) => `<${url}|${escapeMrkdwn(label)}>`;
  const mrkdwn = paragraphs(
    [
      `${emoji} *${escapeMrkdwn(head)}*`.trim(),
      linked(object),
      escapeMrkdwn(place),
      quoted(excerptOf(quote), '>', escapeMrkdwn),
    ],
    [escapeMrkdwn(note)],
    [`*${linked(link)}*`],
  );
  return { text: plainText(message), mrkdwn, url };
}

// Discord shows these as markup, and <@id> as a mention; a backslash shows them as typed.
function escapeMarkdown(value: string): string {
  return value.replace(/[\\*_~`|>#\-[\]()<]/g, '\\$&');
}

// The same for a quote, whose web addresses keep what a backslash would break them with.
function escapeQuote(value: string): string {
  return value
    .split(/(https?:\/\/[^\s<>()[\]\\*`|~]+)/)
    .map((part, index) => (index % 2 === 1 ? part : escapeMarkdown(part)))
    .join('');
}

// The most Discord takes in one message.
const DISCORD_MAX = 2000;

// A quote that would take the message past what Discord takes is left out.
export function discordPayload(message: Message): DeliveryPayload {
  const { emoji, head, object, place, quote, action, link, note, url } = message;
  // Discord shows a link whose text holds a web address as raw markup, so the address is split.
  const linked = (label: string) =>
    `[${escapeMarkdown(label).replaceAll('://', ':\u200B//')}](${url})`;
  const withQuote = (excerpt: string) =>
    paragraphs(
      [
        `${emoji} **${escapeMarkdown(head)}**`.trim(),
        linked(object),
        escapeMarkdown(place),
        excerpt,
      ],
      [escapeMarkdown(note)],
    );
  const actionLine = `\n\n**${linked(link)}**`;
  const full = withQuote(quoted(excerptOf(quote), '> ', escapeQuote));
  const body = full.length + actionLine.length <= DISCORD_MAX ? full : withQuote('');
  return {
    text: plainText(message),
    markdown: body + actionLine,
    url,
    button: { label: action, text: body },
  };
}

// A second push with the same tag replaces the first.
export function pushPayload(message: Message, tag: string): DeliveryPayload {
  const { head, object, quote, detail, url } = message;
  const second = excerptOf(quote, PUSH_QUOTE_MAX) || detail;
  return { title: head, text: [object, second].filter(Boolean).join('\n'), url, tag };
}
