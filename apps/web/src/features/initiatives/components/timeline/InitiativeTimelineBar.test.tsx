import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { formatShortDate } from '@/utils/dates';
import initiatives from '../../../../../messages/en/initiatives.json';
import type { InitiativeSpan } from '../../utils/initiativeTimeline';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'MouseEvent',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

const initiative = {
  teamId: 1,
  health: null,
  progress: { total: 0, completed: 0, canceled: 0 },
} as unknown as Initiative;

// The hover text of an initiative's mark on the track.
async function markTitle(span: InitiativeSpan) {
  const { default: InitiativeTimelineBar } = await import('./InitiativeTimelineBar');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ initiatives }} timeZone="UTC">
        <InitiativeTimelineBar
          initiative={initiative}
          span={span}
          rect={{ left: 0, width: 20 }}
          trackWidth={200}
          dayW={20}
          canEdit={false}
          health={false}
          onBeginDrag={() => {}}
          onOpen={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
  return document.querySelector('[title]')?.getAttribute('title');
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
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
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('InitiativeTimelineBar', () => {
  it('names the date of an initiative with one date on hover', async () => {
    const day = formatShortDate('2026-03-10');
    const at = new Date(2026, 2, 10);
    assert.equal(await markTitle({ kind: 'target', at }), `Target date: ${day}`);
    assert.equal(await markTitle({ kind: 'start', at }), `Start date: ${day}`);
  });
});
