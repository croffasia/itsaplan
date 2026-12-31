import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AgentAnalytics, AgentAnalyticsTotals } from '@/lib/api/endpoints/agentAnalytics';
import agentAnalytics from '../../../../messages/en/agentAnalytics.json';
import { formatPercent } from '../utils/format';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

const totals = (cost: number | null): AgentAnalyticsTotals => ({
  inputTokens: 100,
  outputTokens: 50,
  cost,
  runs: 1,
  errors: 0,
});

const analytics = (cost: number | null, previousCost: number | null): AgentAnalytics => ({
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-08T00:00:00.000Z',
  totals: totals(cost),
  previous: totals(previousCost),
  models: [{ provider: 'acme', model: 'm1', calls: 1, inputTokens: 100, outputTokens: 50, cost }],
  agents: [],
  projects: [],
  teams: [],
  tokensPerDay: [],
});

async function render(data: AgentAnalytics) {
  const { default: StatCards } = await import('./StatCards');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ agentAnalytics }} timeZone="UTC">
        <StatCards data={data} />
      </NextIntlClientProvider>,
    ),
  );
}

// The cost card is the first of the headline figures.
function costCard(): string {
  return document.querySelector('#root > div > div')?.textContent ?? '';
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('StatCards', () => {
  it('compares nothing when no call of the window could be priced', async () => {
    await render(analytics(null, 2));

    const card = costCard();
    assert.ok(card.includes(agentAnalytics.noComparison), card);
    assert.ok(!card.includes(formatPercent(-1)), card);
  });

  it('compares a priced cost with the one before it', async () => {
    await render(analytics(1, 2));

    assert.ok(costCard().includes(formatPercent(-0.5)), costCard());
  });
});
