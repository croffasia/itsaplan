import Image, { type ImageOptions } from '@tiptap/extension-image';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { allowedImageStyle, imageWidth, isSafeLinkHref, titleText } from './rules';
import { extractElements } from './extract-element';
import type { MarkdownState } from './markdown-state';

// Safe inside a double-quoted HTML attribute: a filename may hold any of these.
const escapeAttribute = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

// The backslash is escaped alongside the delimiters: without it `a\)b` serializes
// as `a\\)b`, where the `)` is no longer escaped and ends the URL early.
const markdownDestination = (url: string) => url.replaceAll(/[\\()]/g, '\\$&');

function markdownImage(src: string, alt: string, title: string | null): string {
  const escapedAlt = alt.replaceAll(/[[\]\\]/g, '\\$&');
  const escapedTitle = title ? ` "${title.replaceAll(/["\\]/g, '\\$&')}"` : '';
  return `![${escapedAlt}](${markdownDestination(src)}${escapedTitle})`;
}

// A linked image is moved out of its paragraph with its link, as a bare image is:
// otherwise the paragraph is left behind, empty when the image started it.
export function extractLinkedImages(root: Element) {
  const links = [...root.querySelectorAll('p > a > img')].map((image) => image.parentElement!);
  extractElements(links.filter((link) => link.childNodes.length === 1));
}

export type MarkdownImageOptions = ImageOptions & {
  // An image whose src fails it is not read from HTML or Markdown.
  isAllowedSrc: (src: string) => boolean;
};

// Neither the width nor an embed's `style` fits `![](url)` syntax, so an image
// carrying either serializes as a raw <img> tag (tiptap-markdown runs html:true).
export const MarkdownImage = Image.extend<MarkdownImageOptions>({
  addOptions() {
    return { ...this.parent!(), isAllowedSrc: () => true };
  },

  parseHTML() {
    return (this.parent?.() ?? []).map((rule) => ({
      ...rule,
      getAttrs: (element: HTMLElement) => {
        const src = element.getAttribute('src');
        return src && this.options.isAllowedSrc(src) ? null : false;
      },
    }));
  },

  addAttributes() {
    // The image keeps height:auto and nothing ever sets the inherited height, so
    // it is dropped: it would otherwise reach the document JSON as `height: null`,
    // which the API rejects as an unsupported image attr.
    const { height: _height, ...parent }: Record<string, unknown> = this.parent?.() ?? {};
    return {
      ...parent,
      alt: { default: null, parseHTML: (element) => titleText(element.getAttribute('alt')) },
      title: { default: null, parseHTML: (element) => titleText(element.getAttribute('title')) },
      // Kept so a raw <img style="max-width:50%"> keeps its sizing.
      style: {
        default: null,
        parseHTML: (element) => allowedImageStyle(element.getAttribute('style')),
      },
      width: {
        default: null,
        parseHTML: (element) => imageWidth(element.getAttribute('width')),
        renderHTML: (attributes) => (attributes.width ? { width: attributes.width } : {}),
      },
      // The address the image links to. A link is a mark, and a block such as the image
      // takes no marks, so the image keeps the address of the <a> around it itself.
      href: {
        default: null,
        parseHTML: (element) => {
          const href = element.closest('a')?.getAttribute('href');
          return isSafeLinkHref(href) ? href : null;
        },
        renderHTML: () => ({}),
      },
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    const image = this.parent!({ node, HTMLAttributes });
    const href = node.attrs.href as string | null;
    return href
      ? ['a', { href, target: '_blank', rel: 'noopener noreferrer nofollow' }, image]
      : image;
  },

  addStorage() {
    return {
      markdown: {
        // The image is a block: closing it puts a blank line before the next block, which
        // would otherwise continue the image's line, and a table there is no longer read.
        serialize(state: MarkdownState, node: ProseMirrorNode) {
          const attrs = node.attrs as {
            src?: string;
            alt?: string;
            title?: string;
            width?: number;
            style?: string;
            href?: string;
          };
          const src = attrs.src ?? '';
          const alt = attrs.alt ?? '';
          const title = attrs.title ?? null;
          const { width, style, href } = attrs;
          if (!width && !style) {
            const image = markdownImage(src, alt, title);
            state.write(href ? `[${image}](${markdownDestination(href)})` : image);
          } else {
            const titleAttribute = title ? ` title="${escapeAttribute(title)}"` : '';
            const widthAttribute = width ? ` width="${width}"` : '';
            const styleAttribute = style ? ` style="${escapeAttribute(style)}"` : '';
            const image = `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}"${titleAttribute}${widthAttribute}${styleAttribute}>`;
            state.write(href ? `<a href="${escapeAttribute(href)}">${image}</a>` : image);
          }
          state.closeBlock(node);
        },
        parse: { updateDOM: extractLinkedImages },
      },
    };
  },
});
