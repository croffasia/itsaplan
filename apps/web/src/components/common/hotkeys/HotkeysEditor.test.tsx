import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { HotkeyOverrides } from '@/lib/api/endpoints/settings';
import { DEFAULT_COMBOS, formatCombo } from '@/utils/hotkeys';
import common from '../../../../messages/en/common.json';
import HotkeysEditor from './HotkeysEditor';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    navigator: { configurable: true, value: { userAgent: '' } },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('HotkeysEditor', () => {
  it('shows the palette shortcut in effect when a plain key is stored for it', async () => {
    const changes: HotkeyOverrides[] = [];
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }}>
          <HotkeysEditor
            base={DEFAULT_COMBOS}
            overrides={{ 'palette.toggle': 'p' }}
            onChange={(next) => changes.push(next)}
          />
        </NextIntlClientProvider>,
      ),
    );

    const reset = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Reset shortcut: Open command palette"]',
    )!;
    const row = reset.parentElement!.parentElement!;
    assert.equal(
      row.querySelector('kbd')?.textContent,
      formatCombo(DEFAULT_COMBOS['palette.toggle'], false),
    );
    assert.equal(reset.disabled, false);

    await act(async () => reset.click());
    assert.deepEqual(changes, [{}]);
  });
});
