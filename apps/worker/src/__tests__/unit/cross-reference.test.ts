import { describe, it, expect } from 'bun:test';
import { extractCrossReferences, applyCrossReferenceReplacements } from '../../cross-reference';

describe('extractCrossReferences', () => {
  it('finds a plain mention', () => {
    expect(extractCrossReferences('see ROOMS-524 for details', 'ROOMS')).toEqual([
      { reference: 'ROOMS-524', sequenceId: '524' },
    ]);
  });

  it('finds several distinct mentions, first-seen order', () => {
    expect(extractCrossReferences('ROOMS-2 blocks ROOMS-1, see also ROOMS-2', 'ROOMS')).toEqual([
      { reference: 'ROOMS-2', sequenceId: '2' },
      { reference: 'ROOMS-1', sequenceId: '1' },
    ]);
  });

  it('does not match a prefix or suffix that breaks the word boundary', () => {
    expect(extractCrossReferences('XROOMS-524 and ROOMS-524X', 'ROOMS')).toEqual([]);
  });

  it('does not match a different project key', () => {
    expect(extractCrossReferences('see OTHER-524', 'ROOMS')).toEqual([]);
  });

  it('is case-sensitive, matching Plane identifiers verbatim', () => {
    expect(extractCrossReferences('see rooms-524', 'ROOMS')).toEqual([]);
  });

  it('does not match an identifier that is a path segment of a URL', () => {
    const text = '[Spec](https://linear.app/acme/issue/ROOMS-524/the-spec)';
    expect(extractCrossReferences(text, 'ROOMS')).toEqual([]);
    expect(applyCrossReferenceReplacements(text, 'ROOMS', new Map([['ROOMS-524', 'X-1']]))).toBe(
      text,
    );
  });

  it('rewrites the link label and plain text without changing URLs', () => {
    const branch = 'https://example.org/tree/fix-ROOMS-12';
    const search = 'https://example.org/?issue=ROOMS-13#ROOMS-12';
    const text = `[ROOMS-12](${branch}) and <${search}> then ROOMS-12`;
    expect(extractCrossReferences(text, 'ROOMS')).toEqual([
      { reference: 'ROOMS-12', sequenceId: '12' },
    ]);
    expect(applyCrossReferenceReplacements(text, 'ROOMS', new Map([['ROOMS-12', 'X-1']]))).toBe(
      `[X-1](${branch}) and <${search}> then X-1`,
    );
  });

  it('preserves mixed-case URL schemes and nested parentheses without skipping nearby mentions', () => {
    const url = 'HtTpS://example.org/?filter=(status(open),issue(ROOMS-12))#ROOMS-13';
    const text = `[ROOMS-11](${url})[ROOMS-12](https://example.org)`;
    expect(extractCrossReferences(text, 'ROOMS')).toEqual([
      { reference: 'ROOMS-11', sequenceId: '11' },
      { reference: 'ROOMS-12', sequenceId: '12' },
    ]);
    const replacements = new Map([['ROOMS-12', 'X-1']]);
    expect(applyCrossReferenceReplacements(text, 'ROOMS', replacements)).toBe(
      `[ROOMS-11](${url})[X-1](https://example.org)`,
    );
  });

  it('finds nothing in text with no mention', () => {
    expect(extractCrossReferences('no references here', 'ROOMS')).toEqual([]);
  });
});

describe('applyCrossReferenceReplacements', () => {
  it('substitutes a resolved mention', () => {
    const replacements = new Map([['ROOMS-524', 'MKT-9']]);
    expect(applyCrossReferenceReplacements('see ROOMS-524', 'ROOMS', replacements)).toBe(
      'see MKT-9',
    );
  });

  it('leaves an unresolved mention exactly as-is', () => {
    const replacements = new Map<string, string>();
    expect(applyCrossReferenceReplacements('see ROOMS-524', 'ROOMS', replacements)).toBe(
      'see ROOMS-524',
    );
  });

  it('replaces every occurrence of a repeated mention', () => {
    const replacements = new Map([['ROOMS-524', 'MKT-9']]);
    expect(
      applyCrossReferenceReplacements('ROOMS-524 duplicates ROOMS-524', 'ROOMS', replacements),
    ).toBe('MKT-9 duplicates MKT-9');
  });

  it('resolves one mention and leaves another unresolved in the same text', () => {
    const replacements = new Map([['ROOMS-1', 'MKT-1']]);
    expect(applyCrossReferenceReplacements('ROOMS-1 and ROOMS-2', 'ROOMS', replacements)).toBe(
      'MKT-1 and ROOMS-2',
    );
  });
});
