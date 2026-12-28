import { describe, expect, it } from 'bun:test';
import { getSchema } from '@tiptap/core';
import { documentExtensions } from '../document';
import { diffDocuments, type DiffNode } from '../diff';
import { documentDiffExtensions } from '../diff-marks';

const schema = getSchema([...documentExtensions(), ...documentDiffExtensions]);

const doc = (...content: DiffNode[]): DiffNode => ({ type: 'doc', content });
const text = (value: string, marks?: string[]): DiffNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (value: string, blockId: string | null = null): DiffNode => ({
  type: 'paragraph',
  attrs: { blockId, textAlign: null },
  ...(value ? { content: [text(value)] } : {}),
});
const list = (blockId: string | null, ...items: string[]): DiffNode => ({
  type: 'bulletList',
  attrs: { blockId },
  content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
});
const code = (value: string, blockId: string): DiffNode => ({
  type: 'codeBlock',
  attrs: { blockId, language: null },
  content: [text(value)],
});

// The merged page opens in the comparison's editor.
const opens = (node: DiffNode) => expect(() => schema.nodeFromJSON(node).check()).not.toThrow();

describe('diffDocuments', () => {
  it('finds nothing in two equal versions, whatever their blockIds', () => {
    const changes = diffDocuments(doc(p('One', 'a'), p('Two', 'b')), doc(p('One'), p('Two')));
    expect(changes.changes).toBe(0);
    expect(changes.doc.content!.every((node) => !node.attrs?.diff)).toBe(true);
  });

  it('marks the words taken out and put in a paragraph that changed', () => {
    const changes = diffDocuments(
      doc(p('Intro', 'a'), p('Ship it on Monday', 'b')),
      doc(p('Intro', 'a'), p('Ship it on Friday', 'b')),
    );
    expect(changes.changes).toBe(1);
    expect(changes.doc.content![1]).toMatchObject({
      attrs: { blockId: 'b', diff: 'changed' },
      content: [
        text('Ship it on '),
        text('Monday', ['diffDelete']),
        text('Friday', ['diffInsert']),
      ],
    });
    opens(changes.doc);
  });

  it('marks the blocks only one version has, in reading order', () => {
    const changes = diffDocuments(
      doc(p('Keep', 'a'), p('Old note', 'b'), p('End', 'c')),
      doc(p('Keep', 'a'), p('New section', 'd'), p('End', 'c')),
    );
    expect(changes.doc.content!.map((node) => node.attrs?.diff ?? null)).toEqual([
      null,
      'removed',
      'added',
      null,
    ]);
    expect(changes.changes).toBe(2);
  });

  it('leaves an empty paragraph put in or taken out unmarked', () => {
    const changes = diffDocuments(
      doc(p('Intro', 'a'), p('', 'x'), p('End', 'c')),
      doc(p('Intro', 'a'), p('', 'y'), p('', 'z'), p('End', 'c')),
    );
    expect(changes.changes).toBe(0);
    expect(changes.doc.content).toHaveLength(4);
  });

  it('reads a paragraph edited in a page written as Markdown as one block changed', () => {
    const changes = diffDocuments(
      doc(p('Plan for the launch of the new site')),
      doc(p('Plan for the launch of the new website')),
    );
    expect(changes.doc.content).toHaveLength(1);
    expect(changes.doc.content![0]!.attrs?.diff).toBe('changed');
  });

  it('compares a list item by item', () => {
    const changes = diffDocuments(
      doc(list('l', 'Design', 'Build')),
      doc(list('l', 'Design', 'Build', 'Test')),
    );
    const [changed] = changes.doc.content!;
    expect(changed!.attrs?.diff).toBe('changed');
    expect(changed!.content!.map((item) => item.attrs?.diff ?? null)).toEqual([
      null,
      null,
      'added',
    ]);
    opens(changes.doc);
  });

  it('keeps a list item opening with its paragraph when a block of it is taken out', () => {
    const item = (text: string, nested: DiffNode): DiffNode => ({
      type: 'listItem',
      content: [p(text), nested],
    });
    const changes = diffDocuments(
      doc({ ...list('l'), content: [item('', list(null, 'alpha beta gamma delta'))] }),
      doc({ ...list('l'), content: [item('alpha beta gamma', list(null, 'zeta eta'))] }),
    );
    const [changedItem] = changes.doc.content![0]!.content!;
    expect(changedItem!.content!.map((node) => node.type)).toEqual([
      'paragraph',
      'bulletList',
      'bulletList',
    ]);
    opens(changes.doc);
  });

  it('shows a changed code block as the old one removed and the new one added', () => {
    const changes = diffDocuments(doc(code('let a = 1', 'c')), doc(code('let a = 2', 'c')));
    expect(changes.doc.content!.map((node) => node.attrs?.diff)).toEqual(['removed', 'added']);
    opens(changes.doc);
  });

  it('carries inline code on the diff mark of a changed word', () => {
    const before = doc({
      ...p(''),
      attrs: { blockId: 'c', textAlign: null },
      content: [text('Run '), text('bun test', ['code'])],
    });
    const after = doc({
      ...p(''),
      attrs: { blockId: 'c', textAlign: null },
      content: [text('Run '), text('bun lint', ['code'])],
    });
    const changes = diffDocuments(before, after);
    expect(changes.doc.content![0]!.content).toContainEqual({
      type: 'text',
      text: 'test',
      marks: [{ type: 'diffDelete', attrs: { code: true } }],
    });
    opens(changes.doc);
  });

  it('marks a word changed inside a heading and keeps its marks', () => {
    const before = doc({
      type: 'heading',
      attrs: { blockId: 'h', level: 2, textAlign: null },
      content: [text('Goals', ['bold']), text(' for Q3')],
    });
    const after = doc({
      type: 'heading',
      attrs: { blockId: 'h', level: 2, textAlign: null },
      content: [text('Goals', ['bold']), text(' for Q4')],
    });
    const changes = diffDocuments(before, after);
    expect(changes.doc.content![0]!.content).toEqual([
      text('Goals', ['bold']),
      text(' for '),
      text('Q3', ['diffDelete']),
      text('Q4', ['diffInsert']),
    ]);
    opens(changes.doc);
  });

  it('keeps both texts when a long paragraph is rewritten', () => {
    const before = 'one '.repeat(40_000).trimEnd();
    const after = 'two '.repeat(40_000).trimEnd();
    const changes = diffDocuments(doc(p(before, 'a')), doc(p(after, 'a')));
    expect(changes.doc.content![0]!.content).toEqual([
      text(before, ['diffDelete']),
      text(after, ['diffInsert']),
    ]);
    opens(changes.doc);
  });

  it('compares a page rewritten from start to end at the node limit in bounded time', () => {
    const page = (word: string) =>
      doc(...Array.from({ length: 5000 }, (_, at) => p(`${word} ${at} of the old plan here`)));
    const started = performance.now();
    const changes = diffDocuments(page('first'), page('second'));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(changes.doc.content).toHaveLength(10_000);
  });
});
