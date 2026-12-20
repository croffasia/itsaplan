#!/usr/bin/env bun
// Merges the models.dev catalog into the built-in price table
// (src/modules/agents/core/runtime/model-prices.json). A model in the catalog takes its
// current price, or leaves the table when the catalog prices it no more. A model the
// catalog dropped keeps its last price. The table is written one model per line, sorted,
// so a pull request shows only the prices that changed.

import { readFileSync, writeFileSync } from 'node:fs';
import {
  priceTableFile,
  type PriceTable,
  type TableCost,
} from '#modules/agents/core/runtime/model-pricing';

interface CatalogCost {
  input?: unknown;
  output?: unknown;
  cache_read?: unknown;
  cache_write?: unknown;
  tiers?: (CatalogCost & { tier?: { type?: unknown; size?: unknown } })[];
}

type Catalog = Record<string, { models?: Record<string, { cost?: CatalogCost }> }>;

const CATALOG_URL = 'https://models.dev/api.json';

async function readCatalog(): Promise<Catalog> {
  const res = await fetch(CATALOG_URL);
  if (!res.ok) throw new Error(`${CATALOG_URL} answered ${res.status}`);
  return (await res.json()) as Catalog;
}

function amount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

// A price of zero marks a free endpoint or a flat-fee plan: the model is not priced.
function costOf(raw: CatalogCost | undefined): TableCost | null {
  const input = amount(raw?.input);
  const output = amount(raw?.output);
  if (!raw || !input || !output) return null;
  const tiers = (raw.tiers ?? []).flatMap((tier) => {
    const cost = costOf(tier);
    const size = amount(tier.tier?.size);
    return cost && size && tier.tier?.type === 'context'
      ? [{ ...cost, tier: { type: 'context' as const, size } }]
      : [];
  });
  return {
    input,
    output,
    cache_read: amount(raw.cache_read),
    cache_write: amount(raw.cache_write),
    tiers: tiers.length > 0 ? tiers : undefined,
  };
}

export function mergedTableText(stored: PriceTable, catalog: Catalog): string {
  const table = new Map(
    Object.entries(stored).map(([provider, models]) => [provider, new Map(Object.entries(models))]),
  );
  for (const [provider, { models = {} }] of Object.entries(catalog)) {
    const prices = table.get(provider) ?? new Map<string, TableCost>();
    table.set(provider, prices);
    for (const [model, { cost }] of Object.entries(models)) {
      const priced = costOf(cost);
      if (priced) prices.set(model, priced);
      else prices.delete(model);
    }
  }
  const providers = [...table.keys()].sort().filter((provider) => table.get(provider)!.size > 0);
  const blocks = providers.map((provider) => {
    const models = table.get(provider)!;
    const rows = [...models.keys()]
      .sort()
      .map((model) => `    ${JSON.stringify(model)}: ${JSON.stringify(models.get(model))}`);
    return `  ${JSON.stringify(provider)}: {\n${rows.join(',\n')}\n  }`;
  });
  return `{\n${blocks.join(',\n')}\n}\n`;
}

if (import.meta.main) {
  const stored = JSON.parse(readFileSync(priceTableFile, 'utf-8')) as PriceTable;
  writeFileSync(priceTableFile, mergedTableText(stored, await readCatalog()));
}
