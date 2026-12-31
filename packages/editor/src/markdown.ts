import { getSchema } from '@tiptap/core';
import { DOMParser, type Attrs } from '@tiptap/pm/model';
import MarkdownIt from 'markdown-it';
import { documentExtensions, TightLists } from './document';
import { extractElements } from './extract-element';
import {
  MAX_ATTRIBUTE_CHARS,
  TooLarge,
  limitWork,
  readFragment,
  readPage,
  writeHtml,
} from './html-tree';
import { extractLinkedImages } from './image';
import { markMentions } from './mention';
import { MAX_CODE_LANGUAGE } from './rules';
import { splitTaskLists, useTaskLists } from './task-list';

// The editor JSON of a page written as Markdown, read the way the web editor reads it:
// tiptap-markdown with html:true, linkify and breaks, and the parse hooks of
// documentExtensions in their order.

const schema = getSchema([...documentExtensions(), TightLists]);

const markdown = MarkdownIt({ html: true, linkify: true, breaks: true }).set({
  langPrefix: 'language-',
});
useTaskLists(markdown);
// The HTML writes out the address and the title of a reference at each of its uses, so they are
// counted before it is made, against the limit its tree has.
markdown.core.ruler.push('attribute-limit', ({ tokens }) => {
  let chars = 0;
  for (const { children } of tokens)
    for (const { attrs } of children ?? [])
      for (const [, value] of attrs ?? []) chars += value.length;
  if (chars > MAX_ATTRIBUTE_CHARS) throw new TooLarge();
});
// tiptap-markdown drops the newline markdown-it ends a rendered tag with, except a soft break.
const withoutNewLine =
  <A extends unknown[]>(render: (...args: A) => string) =>
  (...args: A) => {
    const rendered = render(...args);
    return rendered !== '\n' && rendered.endsWith('\n') ? rendered.slice(0, -1) : rendered;
  };
const { rules } = markdown.renderer;
rules.hardbreak = withoutNewLine(rules.hardbreak!);
rules.softbreak = withoutNewLine(rules.softbreak!);
rules.fence = withoutNewLine(rules.fence!);
rules.code_block = withoutNewLine(rules.code_block!);
markdown.renderer.renderToken = withoutNewLine(
  markdown.renderer.renderToken.bind(markdown.renderer),
);

// The JSON repeats the marks around a text with each text inside them, a link with its address and
// title. Every reader of the page loads it, and this is several times that of an ordinary page of
// the largest size.
const MAX_JSON_CHARS = 8_000_000;
const PART_CHARS = 100;

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const blockSelector = Object.values(schema.nodes)
  .filter((node) => node.isBlock)
  .flatMap((node) => node.spec.parseDOM?.map((rule) => rule.tag) ?? [])
  .filter(Boolean)
  .join(',');

function removeWhitespaces(node: HTMLElement): HTMLElement {
  const children = node.childNodes;
  for (let i = children.length - 1; i >= 0; i -= 1) {
    const child = children[i]!;
    if (child.nodeType === TEXT_NODE && child.nodeValue && /^(\n\s\s|\n)$/.test(child.nodeValue))
      node.removeChild(child);
    else if (child.nodeType === ELEMENT_NODE) removeWhitespaces(child as HTMLElement);
  }
  return node;
}

// ProseMirror moves a list that sits in a list into the item before it while it reads the page.
// Done before that, it leaves the tree unchanged during the read, and the lists it keeps valid.
function nestLists(root: HTMLElement) {
  for (const list of root.querySelectorAll('ul, ol')) {
    let item: Element | null = null;
    for (const child of [...list.children])
      if (item && child.matches('ul, ol')) item.append(child);
      else item = child.matches('li') ? child : null;
  }
}

// Null for a page whose HTML is too large or nested too deep to read (html-tree.ts). A save passes
// a smaller cap of HTML nodes, so a page too large for it is refused before ProseMirror reads it.
export function markdownToDocumentJson(
  content: string,
  maxNodes?: number,
): Record<string, unknown> | null {
  try {
    return readDocument(content, maxNodes);
  } catch (error) {
    if (error instanceof TooLarge) return null;
    throw error;
  }
}

// The shared steps are written for a DOM; the light tree holds the part of it they use.
const asElement = (node: unknown) => node as HTMLElement;

function readDocument(content: string, maxNodes?: number): Record<string, unknown> {
  const html = writeHtml(readPage(markdown.render(content), maxNodes));
  const page = readFragment(html.replace(/\n<\/code><\/pre>/g, '</code></pre>'), maxNodes);
  const root = asElement(page);
  splitTaskLists(root);
  for (const item of root.querySelectorAll('.task-list-item')) {
    const input = item.querySelector('input');
    item.setAttribute('data-type', 'taskItem');
    if (input) {
      item.setAttribute('data-checked', String(input.checked));
      input.remove();
    }
  }
  markMentions(root);
  extractLinkedImages(root);
  extractElements(root.querySelectorAll(blockSelector));
  for (const element of root.querySelectorAll('*')) {
    const next = element.nextSibling;
    if (next?.nodeType === TEXT_NODE && !element.closest('pre'))
      next.textContent = next.textContent!.replace(/^\n/, '');
  }
  for (const code of root.querySelectorAll('pre > *'))
    if ((code.getAttribute('class') ?? '').length > MAX_CODE_LANGUAGE)
      code.setAttribute('class', '');
  const tree = readPage(writeHtml(page), maxNodes);
  const body = removeWhitespaces(asElement(tree));
  nestLists(body);
  limitWork(tree);
  const document = DOMParser.fromSchema(schema).parse(body);
  const linkChars = ({ href, title }: Attrs) => JSON.stringify([href, title]).length;
  let chars = 0;
  document.descendants(({ attrs, marks, text }) => {
    chars += PART_CHARS + linkChars(attrs) + (text?.length ?? 0);
    for (const mark of marks) chars += PART_CHARS + linkChars(mark.attrs);
    if (chars > MAX_JSON_CHARS) throw new TooLarge();
  });
  return document.toJSON();
}
