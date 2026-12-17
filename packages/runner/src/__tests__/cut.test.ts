import { describe, it, expect } from 'bun:test';
import { headAndTail, tail } from '../cut';

const EMOJI = '😀';

describe('tail', () => {
  it('keeps the end within the limit, marked as cut', () => {
    const cut = tail(`start${'x'.repeat(100)}end`, 20);
    expect(cut.length).toBeLessThanOrEqual(20);
    expect(cut.startsWith('…')).toBe(true);
    expect(cut.endsWith('end')).toBe(true);
  });

  it('returns a text within the limit as it is', () => {
    expect(tail('short', 20)).toBe('short');
  });

  it('does not split a surrogate pair', () => {
    const cut = tail(EMOJI.repeat(20), 10);
    expect(cut.length).toBeLessThanOrEqual(10);
    // encodeURIComponent throws on half of a surrogate pair.
    expect(() => encodeURIComponent(cut)).not.toThrow();
  });
});

describe('headAndTail', () => {
  it('keeps the start and the end within the limit, with the count cut between them', () => {
    const text = `HEAD${'x'.repeat(1000)}TAIL`;
    const cut = headAndTail(text, 100);
    expect(cut.length).toBeLessThanOrEqual(100);
    expect(cut.startsWith('HEAD')).toBe(true);
    expect(cut.endsWith('TAIL')).toBe(true);
    const count = Number(/\[(\d+) characters cut\]/.exec(cut)?.[1]);
    expect(text.length - count).toBe(cut.replace(/…\[\d+ characters cut\]…/, '').length);
  });

  it('returns a text within the limit as it is', () => {
    expect(headAndTail('short', 20)).toBe('short');
  });

  it('does not split a surrogate pair at either cut', () => {
    for (const offset of [0, 1]) {
      const cut = headAndTail('a'.repeat(offset) + EMOJI.repeat(100), 60);
      expect(cut.length).toBeLessThanOrEqual(60);
      expect(() => encodeURIComponent(cut)).not.toThrow();
    }
  });
});
