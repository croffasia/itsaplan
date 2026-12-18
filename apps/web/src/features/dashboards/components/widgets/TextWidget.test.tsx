import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import common from '../../../../../messages/en/common.json';
import dashboards from '../../../../../messages/en/dashboards.json';
import { WidgetSettingsContext } from '../../context/widgetSettings';
import TextWidget from './TextWidget';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let dom: JSDOM;
let root: Root;
let changes: WidgetConfig[];
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

function render(text: string, { editing = true, fresh = false } = {}) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common, dashboards }} timeZone="UTC">
        <WidgetSettingsContext.Provider value={editing ? { open: () => {}, fresh } : null}>
          <TextWidget
            widget={{ id: 't', type: 'text', x: 0, y: 0, w: 4, h: 4, config: { text } }}
            project={{} as ProjectDetail}
            onConfigChange={editing ? (config) => changes.push(config) : undefined}
          />
        </WidgetSettingsContext.Provider>
      </NextIntlClientProvider>,
    ),
  );
}

const editor = () => document.querySelector('textarea');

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
  changes = [];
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

describe('TextWidget', () => {
  it('is written in place in edit mode: a click opens the editor and Escape closes it', () => {
    render('');
    assert.ok(document.body.textContent?.includes(dashboards.text.write));
    assert.equal(editor(), null);

    act(() => (document.querySelector('[role="button"]') as HTMLElement).click());
    const field = editor();
    assert.ok(field);
    assert.equal(document.activeElement, field);

    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(
        dom.window.HTMLTextAreaElement.prototype,
        'value',
      )!.set!;
      setValue.call(field, 'Hello');
      field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.deepEqual(changes, [{ text: 'Hello' }]);

    act(() => {
      field.dispatchEvent(
        new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    assert.equal(editor(), null);
  });

  it('opens the editor at once on a text widget just added', () => {
    render('', { fresh: true });
    assert.ok(editor());
  });

  it('shows a fenced block as code, never as an agent card', () => {
    render('```issue-import\n{"importId":"draft-1"}\n```', { editing: false });
    assert.ok(document.querySelector('pre code')?.textContent?.includes('draft-1'));
  });

  it('is read only outside edit mode', () => {
    render('', { editing: false });
    assert.ok(document.body.textContent?.includes(dashboards.text.empty));
    assert.equal(document.querySelector('[role="button"]'), null);
  });
});
