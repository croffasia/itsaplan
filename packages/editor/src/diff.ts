// What changed between two versions of a page, as one document that holds both: the blocks of
// each in reading order, a block only one of them has marked `added` or `removed`, and a block
// both have but changed marked `changed`. Inside a changed paragraph or heading the words taken
// out carry the diffDelete mark and the words put in the diffInsert mark; a list, quote or
// table is compared block by block inside. A block is matched by its blockId where both versions
// have one, and by its content where one has none, as a page written as Markdown.

export interface DiffNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DiffNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

export type BlockChange = 'added' | 'removed' | 'changed';

export interface DocumentChanges {
  // The merged page: each block that changed has attrs.diff set to its BlockChange.
  doc: DiffNode;
  // How many blocks of the page's top level changed.
  changes: number;
}

// Blocks compared word by word.
const TEXT_BLOCKS = new Set(['paragraph', 'heading']);
// Blocks whose children are compared block by block.
const CONTAINERS = new Set([
  'blockquote',
  'bulletList',
  'orderedList',
  'taskList',
  'listItem',
  'taskItem',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
]);

// The api compares versions inside a request and the browser on the page, and a page holds up
// to 10,000 nodes, so the work is bounded. Past MAX_CELLS cells a comparison pairs only equal
// items at the ends, and past MAX_PAIRS pairs of blocks between two matched ones it pairs none
// by their words: a page rewritten from start to end shows as removed and added.
const MAX_CELLS = 1_000_000;
const MAX_PAIRS = 10_000;
// The share of words two blocks must have in common to read as one block changed.
const SIMILAR = 0.3;

// The two versions are editor JSON as a page stores it.
export function diffDocuments(before: object, after: object): DocumentChanges {
  const [old, now] = [before as DiffNode, after as DiffNode];
  const content = diffBlocks(old.content ?? [], now.content ?? []);
  return {
    doc: { ...now, content },
    changes: content.filter((node) => node.attrs?.diff).length,
  };
}

// The content of a node without its blockIds, the key two blocks are equal by.
const keys = new WeakMap<DiffNode, string>();
function keyOf(node: DiffNode): string {
  let key = keys.get(node);
  if (key === undefined) {
    key = JSON.stringify(node, (name, value: unknown) => (name === 'blockId' ? undefined : value));
    keys.set(node, key);
  }
  return key;
}

const idOf = (node: DiffNode) =>
  typeof node.attrs?.blockId === 'string' ? (node.attrs.blockId as string) : null;

const sameBlock = (a: DiffNode, b: DiffNode) => {
  const [x, y] = [idOf(a), idOf(b)];
  return x !== null && y !== null ? x === y : keyOf(a) === keyOf(b);
};

const mark = (node: DiffNode, diff: BlockChange): DiffNode => ({
  ...node,
  attrs: { ...node.attrs, diff },
});

function diffBlocks(before: DiffNode[], after: DiffNode[]): DiffNode[] {
  const out: DiffNode[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...align(before, after, sameBlock), [before.length, after.length]]) {
    out.push(...unmatched(before.slice(i, x), after.slice(j, y)));
    if (x < before.length && y < after.length) out.push(...changedBlock(before[x]!, after[y]!));
    i = x + 1;
    j = y + 1;
  }
  return out;
}

// An empty paragraph is spacing, not a change: one put in is shown unmarked, one taken out is
// left out.
const blank = (node: DiffNode) => node.type === 'paragraph' && !node.content?.length;
const asAdded = (node: DiffNode) => (blank(node) ? node : mark(node, 'added'));

// The blocks between two matched ones: one removed and one added of the same kind with words
// in common read as that block changed, the rest as removed and added, in reading order.
function unmatched(removed: DiffNode[], added: DiffNode[]): DiffNode[] {
  const out: DiffNode[] = [];
  let next = 0;
  const pairing = removed.length * added.length <= MAX_PAIRS;
  for (const old of removed.filter((node) => !blank(node))) {
    const like = (node: DiffNode, index: number) =>
      index >= next && node.type === old.type && similarity(old, node) >= SIMILAR;
    const at = pairing ? added.findIndex(like) : -1;
    if (at < 0) {
      out.push(mark(old, 'removed'));
      continue;
    }
    out.push(...added.slice(next, at).map(asAdded));
    out.push(...changedBlock(old, added[at]!));
    next = at + 1;
  }
  out.push(...added.slice(next).map(asAdded));
  return out;
}

// One block both versions hold: unchanged, compared inside, or shown as the old one removed and
// the new one added where its parts cannot be compared (a code block, an image, a new kind).
function changedBlock(old: DiffNode, now: DiffNode): DiffNode[] {
  if (keyOf(old) === keyOf(now)) return [now];
  if (TEXT_BLOCKS.has(old.type) && TEXT_BLOCKS.has(now.type))
    return [{ ...mark(now, 'changed'), content: diffInline(old.content ?? [], now.content ?? []) }];
  if (old.type === now.type && CONTAINERS.has(now.type)) {
    const content = diffBlocks(old.content ?? [], now.content ?? []);
    return [
      {
        ...mark(now, 'changed'),
        content: LIST_ITEMS.has(now.type) ? paragraphFirst(content) : content,
      },
    ];
  }
  return [mark(old, 'removed'), mark(now, 'added')];
}

const LIST_ITEMS = new Set(['listItem', 'taskItem']);

// A list item opens with a paragraph, so its paragraph goes before the blocks taken out of it.
function paragraphFirst(content: DiffNode[]): DiffNode[] {
  const at = content.findIndex((node) => node.type === 'paragraph');
  if (at <= 0) return content;
  return [content[at]!, ...content.slice(0, at), ...content.slice(at + 1)];
}

function similarity(a: DiffNode, b: DiffNode): number {
  const x = wordSetOf(a);
  const y = wordSetOf(b);
  if (x.size === 0 && y.size === 0) return 1;
  let shared = 0;
  for (const word of x) if (y.has(word)) shared++;
  return shared / (x.size + y.size - shared);
}

const wordSets = new WeakMap<DiffNode, Set<string>>();
function wordSetOf(node: DiffNode): Set<string> {
  let words = wordSets.get(node);
  if (!words) {
    words = new Set(wordsOf(node));
    wordSets.set(node, words);
  }
  return words;
}

function wordsOf(node: DiffNode): string[] {
  if (node.text) return node.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return (node.content ?? []).flatMap(wordsOf);
}

// A word, a run of spaces or one other character, with the marks it carries; an inline node
// such as a mention is one token.
interface Token {
  node: DiffNode;
  key: string;
}

function tokensOf(content: DiffNode[]): Token[] {
  return content.flatMap((node) => {
    if (node.type !== 'text' || !node.text) return [{ node, key: keyOf(node) }];
    const marks = JSON.stringify(node.marks ?? []);
    return (node.text.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? []).map((text) => ({
      node: { ...node, text },
      key: `${text}\u0000${marks}`,
    }));
  });
}

function diffInline(before: DiffNode[], after: DiffNode[]): DiffNode[] {
  const old = tokensOf(before);
  const now = tokensOf(after);
  const out: DiffNode[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...align(old, now, (a, b) => a.key === b.key), [old.length, now.length]]) {
    // A long edit can exceed the browser's argument limit in a single push.
    for (; i < x; i++) out.push(withMark(old[i]!.node, 'diffDelete'));
    for (; j < y; j++) out.push(withMark(now[j]!.node, 'diffInsert'));
    if (y < now.length) out.push(now[y]!.node);
    i = x + 1;
    j = y + 1;
  }
  return joinText(out);
}

// Inline code takes no other mark, so a word of code taken out or put in carries the code on
// its diff mark instead.
function withMark(node: DiffNode, type: string): DiffNode {
  const marks = node.marks ?? [];
  if (!marks.some((one) => one.type === 'code')) return { ...node, marks: [...marks, { type }] };
  return {
    ...node,
    marks: [...marks.filter((one) => one.type !== 'code'), { type, attrs: { code: true } }],
  };
}

// Text nodes next to each other with the same marks, as one.
function joinText(nodes: DiffNode[]): DiffNode[] {
  const out: DiffNode[] = [];
  for (const node of nodes) {
    const last = out[out.length - 1];
    if (
      last?.type === 'text' &&
      node.type === 'text' &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])
    )
      out[out.length - 1] = { ...last, text: `${last.text}${node.text}` };
    else out.push(node);
  }
  return out;
}

// The index pairs of the longest run of items both lists hold in the same order.
function align<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): [number, number][] {
  let start = 0;
  while (start < a.length && start < b.length && same(a[start]!, b[start]!)) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && same(a[endA - 1]!, b[endB - 1]!)) {
    endA--;
    endB--;
  }
  const head = Array.from({ length: start }, (_, k): [number, number] => [k, k]);
  const tail = Array.from({ length: a.length - endA }, (_, k): [number, number] => [
    endA + k,
    endB + k,
  ]);
  const n = endA - start;
  const m = endB - start;
  if (n === 0 || m === 0 || n * m > MAX_CELLS) return [...head, ...tail];

  // lengths[r][c]: the longest common run of a[start + r..endA) and b[start + c..endB).
  const width = m + 1;
  const lengths = new Uint32Array((n + 1) * width);
  for (let r = n - 1; r >= 0; r--)
    for (let c = m - 1; c >= 0; c--)
      lengths[r * width + c] = same(a[start + r]!, b[start + c]!)
        ? lengths[(r + 1) * width + c + 1]! + 1
        : Math.max(lengths[(r + 1) * width + c]!, lengths[r * width + c + 1]!);
  const middle: [number, number][] = [];
  let r = 0;
  let c = 0;
  while (r < n && c < m) {
    if (same(a[start + r]!, b[start + c]!)) {
      middle.push([start + r, start + c]);
      r++;
      c++;
    } else if (lengths[(r + 1) * width + c]! >= lengths[r * width + c + 1]!) r++;
    else c++;
  }
  return [...head, ...middle, ...tail];
}
