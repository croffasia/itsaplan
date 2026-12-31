import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { Tag } from 'lucide-react';
import type { ActivityPayload } from '@/lib/api/endpoints/activity';
import { INITIATIVE_ACTION_ICON } from '@/utils/activityIcons';
import common from '../../messages/en/common.json';
import initiatives from '../../messages/en/initiatives.json';
import { useInitiativeActivityText } from './useInitiativeActivityText';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

function Line({ action, payload }: { action: string; payload: ActivityPayload }) {
  return <p>{useInitiativeActivityText()({ action, payload })}</p>;
}

function render(action: string, payload: ActivityPayload): string {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common, initiatives }} timeZone="UTC">
        <Line action={action} payload={payload} />
      </NextIntlClientProvider>,
    ),
  );
  return document.querySelector('p')?.textContent ?? '';
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const { createRoot } = await import('react-dom/client');
  const element = document.querySelector('#root');
  assert.ok(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useInitiativeActivityText', () => {
  it('names the label added to or removed from the initiative, with the label icon', () => {
    assert.equal(render('label_add', { to: { value: 'Q3' } }), 'added label Q3');
    assert.equal(render('label_remove', { from: { value: 'Q3' } }), 'removed label Q3');
    assert.equal(INITIATIVE_ACTION_ICON.label_add, Tag);
    assert.equal(INITIATIVE_ACTION_ICON.label_remove, Tag);
  });
});
