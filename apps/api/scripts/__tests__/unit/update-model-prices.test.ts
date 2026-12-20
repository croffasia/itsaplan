import { describe, expect, it } from 'bun:test';
import { mergedTableText } from '../../update-model-prices';

describe('mergedTableText', () => {
  it('updates and adds priced models, drops unpriced ones and keeps the rest', () => {
    const stored = {
      openai: {
        'gpt-old': { input: 1, output: 2 },
        'gpt-changed': { input: 1, output: 2 },
        'gpt-free-now': { input: 1, output: 2 },
      },
    };
    const catalog = {
      openai: {
        models: {
          'gpt-changed': {
            cost: {
              input: 3,
              output: 4,
              reasoning: 9,
              tiers: [
                { input: 6, output: 8, tier: { type: 'context', size: 200_000 } },
                { input: 1, output: 1, tier: { type: 'batch', size: 1 } },
              ],
            },
          },
          'gpt-free-now': { cost: { input: 0, output: 0 } },
          'gpt-no-cost': {},
        },
      },
      newco: { models: { 'model-a': { cost: { input: 0.5, output: 1, cache_read: 0.1 } } } },
    };

    const text = mergedTableText(stored, catalog);
    expect(JSON.parse(text)).toEqual({
      newco: { 'model-a': { input: 0.5, output: 1, cache_read: 0.1 } },
      openai: {
        'gpt-changed': {
          input: 3,
          output: 4,
          tiers: [{ input: 6, output: 8, tier: { type: 'context', size: 200_000 } }],
        },
        'gpt-old': { input: 1, output: 2 },
      },
    });
    // One model per line, so a pull request shows only the prices that changed.
    expect(text.split('\n')).toContain('    "gpt-old": {"input":1,"output":2}');
  });
});
