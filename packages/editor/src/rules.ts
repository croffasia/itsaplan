// The values a page may hold. The api checks stored JSON against them, and the editor
// reads Markdown and HTML with them, so a page written either way stays valid.

export const TEXT_ALIGNMENTS = ['left', 'center', 'right'];
export const ORDERED_LIST_TYPES = ['a', 'A', 'i', 'I', '1'];
// Markdown numbers a list from 0 up to nine digits.
export const MAX_LIST_START = 999_999_999;
export const MAX_CELL_SPAN = 100;
export const MAX_COLUMN_WIDTH = 10_000;
export const MAX_CODE_LANGUAGE = 100;
// The alt of an image, and its title or a link's.
export const MAX_TITLE = 1_000;

// The nodes that carry a blockId, the target of a link to one block.
export const DOCUMENT_BLOCK_TYPES = [
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'bulletList',
  'orderedList',
  'taskList',
  'table',
  'horizontalRule',
  'image',
  'documentBlock',
];

export const isBlockId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

// A block an extension draws is named by the extension's kind and its own ref there.
export const isDocumentBlockKind = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(value);

export const isDocumentBlockRef = isBlockId;

// A mention is @handle: a member's username, or an agent's. A handle holds letters,
// digits and . _ -, and never ends on . or -, so a mention that closes a sentence keeps
// the punctuation out of it. The lookbehind keeps an email address (name@example.com)
// and a doubled @ from reading as one.
const HANDLE = '[a-zA-Z0-9_](?:[a-zA-Z0-9._-]*[a-zA-Z0-9_])?';
export const MENTION_RE = new RegExp(`(?<![\\w@.-])@(${HANDLE})`, 'g');
const MENTION_HANDLE_RE = new RegExp(`^${HANDLE}$`);

export const isMentionHandle = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 100 && MENTION_HANDLE_RE.test(value);

const hasUnsafeUrlCharacter = (value: string) =>
  [...value].some(
    (character) => character === '\\' || /[\p{White_Space}\p{Cc}\p{Cf}]/u.test(character),
  );

function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

export function isSafeLinkHref(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 2_048 ||
    hasUnsafeUrlCharacter(value)
  )
    return false;
  if (value.startsWith('#')) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  if (/^(mailto:|tel:)/i.test(value)) return value.slice(value.indexOf(':') + 1).length > 0;
  return isWebUrl(value);
}

// A page's own file. A path with a project names the project the page was in when it was added.
const DOCUMENT_ASSET_PATH =
  /^\/(?:protected-media\/)?(?:projects\/[A-Za-z0-9._~%+-]+\/)?documents\/[1-9]\d*\/assets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/raw$/i;
const WORKSPACE_FILE_PATH =
  /^\/protected-media\/workspaces\/[1-9]\d*\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/raw$/i;

// A page shows images from the web, its own uploads and the files its workspace keeps,
// such as those of a document template. Any other path would be read from the web origin
// of whoever opens the page.
export function isSafeDocumentImageSource(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 4_096 ||
    hasUnsafeUrlCharacter(value)
  )
    return false;
  return DOCUMENT_ASSET_PATH.test(value) || WORKSPACE_FILE_PATH.test(value) || isWebUrl(value);
}

// The gallery covers: gradients the web app draws from the palette's chart colours,
// stored by name so a cover follows the theme it is shown in.
export const DOCUMENT_COVER_GRADIENTS = Array.from(
  { length: 8 },
  (_, index) => `gradient-${index + 1}`,
);

// A page cover is an image a page may show, or a gallery gradient.
export const isDocumentCover = (value: unknown): value is string =>
  isSafeDocumentImageSource(value) ||
  (typeof value === 'string' && DOCUMENT_COVER_GRADIENTS.includes(value));

export const isHexColor = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);

const RGB = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/i;

// The colour a page stores, as hex. The browser writes a colour back as rgb() when it
// serializes the editor's HTML, so that form is read as hex. Any other colour is dropped
// and the text stays.
export function documentColor(value: string | null | undefined): string | null {
  const color = value?.replace(/['"]+/g, '').trim();
  if (!color) return null;
  if (isHexColor(color)) return color;
  const rgb = RGB.exec(color);
  if (!rgb) return null;
  const channels = rgb.slice(1, 4).map(Number);
  const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
  if (channels.some((channel) => channel > 255) || !(alpha >= 0 && alpha <= 1)) return null;
  const hex = (channel: number) => channel.toString(16).padStart(2, '0');
  return `#${channels.map(hex).join('')}${alpha < 1 ? hex(Math.round(alpha * 255)) : ''}`;
}

// An image's inline style is applied for every reader of the text that carries it, so
// only its sizing survives: any other declaration (position, inset, z-index) could lay
// the image over the whole page.
const IMAGE_STYLE_PROPERTIES = new Set(['width', 'max-width']);
// A pixel or percentage length, capped like the image width, or `auto`.
const IMAGE_STYLE_LENGTH = /^(?:auto|[1-9]\d{0,3}px|(?:100|[1-9]\d?)%)$/;

function imageStyleDeclarations(css: string) {
  return css
    .split(';')
    .filter((declaration) => declaration.trim())
    .map((declaration) => {
      const colon = declaration.indexOf(':');
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration
        .slice(colon + 1)
        .trim()
        .toLowerCase();
      return {
        allowed:
          colon !== -1 && IMAGE_STYLE_PROPERTIES.has(property) && IMAGE_STYLE_LENGTH.test(value),
        text: `${property}: ${value}`,
      };
    });
}

export function allowedImageStyle(css: string | null | undefined): string | null {
  if (!css) return null;
  const kept = imageStyleDeclarations(css).filter((declaration) => declaration.allowed);
  return kept.length > 0 ? kept.map((declaration) => declaration.text).join('; ') : null;
}

export function isAllowedImageStyle(css: unknown): boolean {
  if (typeof css !== 'string') return false;
  const declarations = imageStyleDeclarations(css);
  return declarations.length > 0 && declarations.every((declaration) => declaration.allowed);
}

export function integerIn(value: string | null, minimum: number, maximum: number): number | null {
  const number = Number.parseInt(value ?? '', 10);
  return number >= minimum && number <= maximum ? number : null;
}

export const imageWidth = (value: string | null) => integerIn(value, 1, 4_096);

// Cut to the length a page may hold, and not between the halves of a surrogate pair: jsonb
// refuses half of one.
export const titleText = (value: string | null) =>
  value?.slice(0, MAX_TITLE).replace(/[\ud800-\udbff]$/, '') ?? null;
