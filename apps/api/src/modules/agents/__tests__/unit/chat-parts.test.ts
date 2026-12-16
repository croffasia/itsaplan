import { describe, it, expect } from 'bun:test';
import { toolText } from '../../chat-parts';
import { TOOL_TEXT_LIMIT } from '../../model';

describe('toolText', () => {
  it('keeps the start and the end of an outsized call, with the count cut between them', () => {
    const text = toolText(`HEAD${'x'.repeat(40_000)}TAIL`)!;
    expect(text.length).toBeLessThanOrEqual(TOOL_TEXT_LIMIT);
    expect(text.startsWith('HEAD')).toBe(true);
    expect(text.endsWith('TAIL')).toBe(true);
    const cut = Number(/…\[(\d+) characters cut\]…/.exec(text)?.[1]);
    expect(text.replace(/…\[\d+ characters cut\]…/, '').length).toBe(40_008 - cut);
  });

  it('does not split a surrogate pair', () => {
    for (const prefix of ['', 'a']) {
      const text = toolText(prefix + '😀'.repeat(20_000))!;
      expect(text.length).toBeLessThanOrEqual(TOOL_TEXT_LIMIT);
      // encodeURIComponent throws on half of a surrogate pair.
      expect(() => encodeURIComponent(text)).not.toThrow();
    }
  });
});
