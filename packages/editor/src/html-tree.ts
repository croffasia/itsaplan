import { html as parse5Html, parse, parseFragment, serialize } from 'parse5';
import type { Token, TreeAdapter, TreeAdapterTypeMap } from 'parse5';

// The HTML of a page, read by parse5 into nodes that hold only what the Markdown reader, the
// parse rules of the editor's extensions and ProseMirror's DOMParser ask of a DOM. The api has no
// DOM, and a full one costs far more than the rest of the reading.

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const COMMENT_NODE = 8;
const DOCUMENT_NODE = 9;
const FRAGMENT_NODE = 11;
const HTML = parse5Html.NS.HTML;

// Thrown while a tree is built, so a page that grows as it is read is stopped before it takes
// time or memory.
export class TooLarge extends Error {}

// Markdown nests blocks at most 100 deep (markdown-it's maxNesting), as deep as an editor page may
// be; the rest is room for marks and table bodies.
const MAX_DEPTH = 128;
// parse5 opens the formatting tags still open again inside each new block, attributes included,
// so both can grow with the square of the page. A save reads a page up to a smaller cap; this one
// is for a page stored before its editor JSON was.
const MAX_NODES = 50_000;
export const MAX_ATTRIBUTE_CHARS = 1_000_000;
// The nodes ProseMirror makes of the tree, each times the tags around it (limitWork).
const MAX_WORK = 1_000_000;
const MAX_SPACES = 1_000;

class HtmlNode {
  parentNode: HtmlParent | null = null;
  previousSibling: HtmlNode | null = null;
  nextSibling: HtmlNode | null = null;
  nodeValue: string | null = null;

  constructor(
    readonly ownerDocument: HtmlDocument,
    readonly nodeType: number,
    readonly nodeName: string,
  ) {
    ownerDocument.countNode();
  }

  get parentElement(): HtmlElement | null {
    return this.parentNode instanceof HtmlElement ? this.parentNode : null;
  }

  get textContent(): string {
    return this.nodeValue ?? '';
  }

  set textContent(value: string) {
    this.nodeValue = value;
  }

  // The text of a Text node, under the name its own interface gives it.
  get data(): string {
    return this.nodeValue ?? '';
  }

  remove() {
    this.parentNode?.removeChild(this);
  }

  replaceWith(...nodes: (HtmlNode | string)[]) {
    const { parentNode, nextSibling } = this;
    this.remove();
    for (const node of nodes) parentNode?.insertBefore(node, nextSibling);
  }
}

class HtmlParent extends HtmlNode {
  firstChild: HtmlNode | null = null;
  lastChild: HtmlNode | null = null;
  depth = 0;
  // The lists last read from this node, kept until the tree changes: a table's rule asks for the
  // same row and columns for each of its cells.
  private lists = new Map<string, HtmlNode[]>();
  private listsOf = 0;

  private list<T extends HtmlNode>(name: string, read: () => T[]): T[] {
    const { changes } = this.ownerDocument;
    if (this.listsOf !== changes) this.lists.clear();
    this.listsOf = changes;
    let list = this.lists.get(name) as T[] | undefined;
    if (!list) this.lists.set(name, (list = read()));
    return list;
  }

  get childNodes(): HtmlNode[] {
    return this.list('childNodes', () => {
      const nodes = [];
      for (let node = this.firstChild; node; node = node.nextSibling) nodes.push(node);
      return nodes;
    });
  }

  get children(): HtmlElement[] {
    return this.list('children', () =>
      this.childNodes.filter((node) => node instanceof HtmlElement),
    );
  }

  get firstElementChild(): HtmlElement | null {
    let node = this.firstChild;
    while (node && !(node instanceof HtmlElement)) node = node.nextSibling;
    return node;
  }

  override get textContent(): string {
    let text = '';
    for (const node of descendants(this)) if (node.nodeType === TEXT_NODE) text += node.data;
    return text;
  }

  insertBefore(added: HtmlNode | string, before: HtmlNode | null) {
    if (added instanceof HtmlFragment) {
      for (const node of added.childNodes) this.insertBefore(node, before);
      return;
    }
    const node = typeof added === 'string' ? this.ownerDocument.createTextNode(added) : added;
    node.remove();
    this.ownerDocument.changes += 1;
    node.parentNode = this;
    node.nextSibling = before;
    node.previousSibling = before ? before.previousSibling : this.lastChild;
    if (node.previousSibling) node.previousSibling.nextSibling = node;
    else this.firstChild = node;
    if (before) before.previousSibling = node;
    else this.lastChild = node;
    if (node instanceof HtmlParent) {
      node.depth = this.depth + 1;
      if (node.depth > MAX_DEPTH) throw new TooLarge();
    }
  }

  append(...nodes: (HtmlNode | string)[]) {
    for (const node of nodes) this.insertBefore(node, null);
  }

  appendChild(node: HtmlNode) {
    this.insertBefore(node, null);
  }

  removeChild(node: HtmlNode) {
    this.ownerDocument.changes += 1;
    if (node.previousSibling) node.previousSibling.nextSibling = node.nextSibling;
    else this.firstChild = node.nextSibling;
    if (node.nextSibling) node.nextSibling.previousSibling = node.previousSibling;
    else this.lastChild = node.previousSibling;
    node.parentNode = node.previousSibling = node.nextSibling = null;
  }

  querySelector(selector: string): HtmlElement | null {
    const matches = selectorOf(selector);
    for (const node of descendants(this))
      if (node instanceof HtmlElement && matches(node)) return node;
    return null;
  }

  querySelectorAll(selector: string): HtmlElement[] {
    return this.list(selector, () => {
      const matches = selectorOf(selector);
      const elements = [];
      for (const node of descendants(this))
        if (node instanceof HtmlElement && matches(node)) elements.push(node);
      return elements;
    });
  }
}

class HtmlFragment extends HtmlParent {}

class HtmlElement extends HtmlParent {
  readonly tagName: string;
  readonly attributes = new Map<string, Token.Attribute>();
  // A <template> keeps its content apart from its children.
  content: HtmlFragment | null = null;

  constructor(
    ownerDocument: HtmlDocument,
    readonly localName: string,
    readonly namespaceURI: string,
    attrs: Iterable<Token.Attribute> = [],
  ) {
    const tagName = namespaceURI === HTML ? localName.toUpperCase() : localName;
    super(ownerDocument, ELEMENT_NODE, tagName);
    this.tagName = tagName;
    for (const attribute of attrs) this.addAttribute(attribute);
  }

  // Under the name the page gives it: an SVG link has its address in xlink:href.
  addAttribute(attribute: Token.Attribute) {
    this.ownerDocument.countAttribute(attribute);
    const { prefix, name } = attribute;
    this.attributes.set(prefix ? `${prefix}:${name}` : name, attribute);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name)?.value ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  setAttribute(name: string, value: string) {
    this.addAttribute({ name, value });
  }

  get classList(): string[] & { contains: (name: string) => boolean } {
    const names = this.getAttribute('class')?.split(/\s+/).filter(Boolean) ?? [];
    return Object.assign(names, { contains: (name: string) => names.includes(name) });
  }

  get checked(): boolean {
    return this.hasAttribute('checked');
  }

  get style(): Style {
    return styleOf(this.getAttribute('style'));
  }

  matches(selector: string): boolean {
    return selectorOf(selector)(this);
  }

  closest(selector: string): HtmlElement | null {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }

  cloneNode(): HtmlElement {
    return new HtmlElement(
      this.ownerDocument,
      this.localName,
      this.namespaceURI,
      this.attributes.values(),
    );
  }
}

class HtmlDocument {
  changes = 0;
  private nodes = 0;
  private attributeChars = 0;

  constructor(private readonly maxNodes: number) {}

  countNode() {
    this.nodes += 1;
    if (this.nodes > this.maxNodes) throw new TooLarge();
  }

  countAttribute({ name, value }: Token.Attribute) {
    this.attributeChars += name.length + value.length;
    if (this.attributeChars > MAX_ATTRIBUTE_CHARS) throw new TooLarge();
  }

  createElement(name: string): HtmlElement {
    return new HtmlElement(this, name, HTML);
  }

  createTextNode(text: string): HtmlNode {
    const node = new HtmlNode(this, TEXT_NODE, '#text');
    node.nodeValue = text;
    return node;
  }

  createDocumentFragment(): HtmlFragment {
    return new HtmlFragment(this, FRAGMENT_NODE, '#document-fragment');
  }

  // Walks text nodes only, whatever it is asked to show.
  createTreeWalker(root: HtmlParent) {
    const texts = descendants(root);
    return {
      nextNode() {
        for (let next = texts.next(); !next.done; next = texts.next())
          if (next.value.nodeType === TEXT_NODE) return next.value;
        return null;
      },
    };
  }
}

function* descendants(root: HtmlParent): Generator<HtmlNode> {
  let node = root.firstChild;
  while (node) {
    yield node;
    let next: HtmlNode | null = node instanceof HtmlParent ? node.firstChild : null;
    for (let up: HtmlNode | null = node; !next && up && up !== root; up = up.parentNode)
      next = up.nextSibling;
    node = next;
  }
}

// The inline style as the parse rules read it: the last value of each property, in lower case.
class Style {
  constructor(private readonly properties: Map<string, string>) {}

  get length() {
    return this.properties.size;
  }

  getPropertyValue(name: string): string {
    return this.properties.get(name) ?? '';
  }

  get textAlign() {
    return this.getPropertyValue('text-align');
  }

  get fontWeight() {
    return this.getPropertyValue('font-weight');
  }

  get fontStyle() {
    return this.getPropertyValue('font-style');
  }

  get whiteSpace() {
    return this.getPropertyValue('white-space');
  }
}

const NO_STYLE = new Style(new Map());

// A browser drops a value that is not one of its property's, so the one before it stays.
const STYLE_VALUES = new Map([
  ['font-weight', /^(normal|bold|bolder|lighter|\d{1,4}|inherit|initial|unset)$/],
  ['font-style', /^(normal|italic|oblique|inherit|initial|unset)\b/],
  ['text-align', /^(left|right|center|justify|start|end|inherit|initial|unset)$/],
]);
// The words of a `font` value that come before its size.
const FONT_WORDS = /^((normal|italic|oblique|small-caps|bold|bolder|lighter|[1-9]00)\s+)*/;

function styleOf(css: string | null): Style {
  if (!css) return NO_STYLE;
  const properties = new Map<string, string>();
  const set = (name: string, value: string) => {
    if (value && (STYLE_VALUES.get(name)?.test(value) ?? true)) properties.set(name, value);
  };
  for (const declaration of css.toLowerCase().split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 1) continue;
    const name = declaration.slice(0, colon).trim();
    const value = declaration
      .slice(colon + 1)
      .replace(/!\s*important\s*$/, '')
      .trim();
    set(name, value);
    // Without a size and a family it is a word such as inherit.
    if (name !== 'font' || !/\s/.test(value)) continue;
    const words = FONT_WORDS.exec(value)![0];
    set('font-weight', /bolder|bold|lighter|[1-9]00/.exec(words)?.[0] ?? 'normal');
    set('font-style', /italic|oblique/.exec(words)?.[0] ?? 'normal');
  }
  return new Style(properties);
}

type Matcher = (element: HtmlElement) => boolean;

const selectors = new Map<string, Matcher>();

function selectorOf(selector: string): Matcher {
  let matcher = selectors.get(selector);
  if (!matcher) selectors.set(selector, (matcher = compileSelector(selector)));
  return matcher;
}

const SIMPLE_SELECTOR =
  /\*|\.([\w-]+)|\[([\w-]+)(?:(\^?=)"([^"]*)")?\]|:not\(([^()]+)\)|([a-z][a-z0-9]*)/y;

// The selectors the parse rules are written with: names, classes, attributes, :not() and the
// child combinator. Any other is a new rule this has to learn, so it throws.
function compileSelector(selector: string): Matcher {
  if (selector.includes(',')) {
    const parts = selector.split(',').map((part) => compileSelector(part.trim()));
    return (element) => parts.some((matches) => matches(element));
  }
  const child = selector.lastIndexOf('>');
  if (child !== -1) {
    const parent = compileSelector(selector.slice(0, child).trim());
    const own = compileSelector(selector.slice(child + 1).trim());
    return (element) =>
      own(element) && element.parentElement !== null && parent(element.parentElement);
  }
  const tests: Matcher[] = [];
  SIMPLE_SELECTOR.lastIndex = 0;
  while (SIMPLE_SELECTOR.lastIndex < selector.length) {
    const match = SIMPLE_SELECTOR.exec(selector);
    if (!match) throw new Error(`Unsupported selector: ${selector}`);
    const [, className, attribute, operator, value, not, name] = match;
    const { lastIndex } = SIMPLE_SELECTOR;
    if (className) tests.push((element) => element.classList.contains(className));
    else if (attribute && operator === '^=')
      tests.push((element) => element.getAttribute(attribute)?.startsWith(value!) ?? false);
    else if (attribute && operator)
      tests.push((element) => element.getAttribute(attribute) === value);
    else if (attribute) tests.push((element) => element.hasAttribute(attribute));
    else if (not) {
      const excluded = compileSelector(not);
      tests.push((element) => !excluded(element));
    } else if (name) tests.push((element) => element.localName === name);
    SIMPLE_SELECTOR.lastIndex = lastIndex;
  }
  return (element) => tests.every((test) => test(element));
}

type HtmlTree = TreeAdapterTypeMap<
  HtmlNode,
  HtmlParent,
  HtmlNode,
  HtmlParent,
  HtmlFragment,
  HtmlElement,
  HtmlNode,
  HtmlNode,
  HtmlElement,
  HtmlNode
>;

const isText = (node: HtmlNode | null) => node?.nodeType === TEXT_NODE;

const { QUIRKS, NO_QUIRKS } = parse5Html.DOCUMENT_MODE;

function treeAdapter(document: HtmlDocument, mode = NO_QUIRKS): TreeAdapter<HtmlTree> {
  const insertText = (parent: HtmlParent, text: string, before: HtmlNode | null) => {
    const previous = before ? before.previousSibling : parent.lastChild;
    if (isText(previous)) previous!.nodeValue += text;
    else parent.insertBefore(text, before);
  };
  return {
    createDocument: () => new HtmlParent(document, DOCUMENT_NODE, '#document'),
    createDocumentFragment: () => document.createDocumentFragment(),
    createElement: (name, namespace, attrs) => new HtmlElement(document, name, namespace, attrs),
    createTextNode: (text) => document.createTextNode(text),
    createCommentNode(text) {
      const node = new HtmlNode(document, COMMENT_NODE, '#comment');
      node.nodeValue = text;
      return node;
    },
    appendChild: (parent, node) => parent.insertBefore(node, null),
    insertBefore: (parent, node, before) => parent.insertBefore(node, before),
    insertText: (parent, text) => insertText(parent, text, null),
    insertTextBefore: insertText,
    detachNode: (node) => node.remove(),
    adoptAttributes(element, attrs) {
      for (const attribute of attrs)
        if (!element.hasAttribute(attribute.name)) element.addAttribute(attribute);
    },
    setTemplateContent(template, content) {
      template.content = content;
    },
    getTemplateContent(template) {
      template.content!.depth = template.depth + 1;
      return template.content!;
    },
    setDocumentType() {},
    setDocumentMode() {},
    getDocumentMode: () => mode,
    getFirstChild: (node) => node.firstChild,
    getChildNodes: (node) => node.childNodes,
    getParentNode: (node) => node.parentNode,
    getAttrList: (element) => [...element.attributes.values()],
    getTagName: (element) => element.localName,
    getNamespaceURI: (element) => element.namespaceURI as parse5Html.NS,
    getTextNodeContent: (node) => node.data,
    getCommentNodeContent: (node) => node.data,
    getDocumentTypeNodeName: () => 'html',
    getDocumentTypeNodePublicId: () => '',
    getDocumentTypeNodeSystemId: () => '',
    isTextNode: (node): node is HtmlNode => isText(node),
    isCommentNode: (node): node is HtmlNode => node.nodeType === COMMENT_NODE,
    isDocumentTypeNode: (_node): _node is HtmlNode => false,
    isElementNode: (node): node is HtmlElement => node instanceof HtmlElement,
    setNodeSourceCodeLocation() {},
    getNodeSourceCodeLocation: () => null,
    updateNodeSourceCodeLocation() {},
  };
}

// The body of a page's HTML. It has no doctype, so it is read in quirks mode, as a browser does.
export function readPage(html: string, maxNodes = MAX_NODES): HtmlElement {
  const document = parse(`<body>${html}</body>`, {
    scriptingEnabled: false,
    treeAdapter: treeAdapter(new HtmlDocument(maxNodes), QUIRKS),
  });
  return checked(document).querySelector('body')!;
}

// The same HTML, read as the content of a body that is already there.
export function readFragment(html: string, maxNodes = MAX_NODES): HtmlFragment {
  const document = new HtmlDocument(maxNodes);
  return checked(
    parseFragment(document.createElement('body'), html, {
      scriptingEnabled: false,
      treeAdapter: treeAdapter(document),
    }),
  );
}

export const writeHtml = (node: HtmlParent): string =>
  serialize(node, { scriptingEnabled: false, treeAdapter: treeAdapter(node.ownerDocument) });

// parse5 moves elements after it inserts them, and one that is moved takes its children deeper.
function checked<T extends HtmlParent>(root: T): T {
  for (const node of descendants(root))
    if (node instanceof HtmlParent) {
      node.depth = node.parentNode!.depth + 1;
      if (node.depth > MAX_DEPTH) throw new TooLarge();
    }
  return root;
}

const isCode = (text: HtmlNode) => {
  const pre = text.parentElement?.closest('pre');
  return pre ? pre.querySelectorAll(':not(code)').length === 0 : false;
};

// ProseMirror reads some pages in far more time than their tree is large. Each text, and each line
// of a text that keeps its lines, takes the marks of all the tags around it. Each cell of a table
// goes through its whole row. Outside a code block, a run of spaces that is kept takes the square
// of its length. Lists moved into an item since the tree was read took their children deeper.
export function limitWork(root: HtmlParent) {
  checked(root);
  let work = 0;
  for (const node of descendants(root)) {
    let nodes = 1;
    if (isText(node) && !isCode(node)) {
      node.nodeValue = node.data.replace(/[ \t\r\n\f]+/g, (spaces) => spaces.slice(0, MAX_SPACES));
      nodes = node.data.split(/[\r\n]/).length;
    }
    work += nodes * node.parentNode!.depth;
    if (node instanceof HtmlElement && /^t[dh]$/.test(node.localName))
      work += node.parentNode!.children.length;
    if (work > MAX_WORK) throw new TooLarge();
  }
}
