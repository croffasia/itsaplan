import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetType } from '@/utils/dashboardWidgets';
import { offeredKinds, type WidgetKind } from '@/utils/dashboardWidgetKinds';
import dashboards from '../../../../messages/en/dashboards.json';
import common from '../../../../messages/en/common.json';
import sections from '../../../../messages/en/sections.json';
import { CORE_WIDGETS } from '../utils/coreWidgets';
import AddWidgetPanel from './AddWidgetPanel';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let dom: JSDOM;
let root: Root;
let calls: string[];
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

// A report widget another edition has, listed locked.
const LOCKED: WidgetKind = {
  ...CORE_WIDGETS[0]!,
  type: 'report_flow',
  group: 'reports',
  Body: undefined,
  Settings: undefined,
  locked: 'dashboard-widgets',
};

function render(
  addedTypes: WidgetType[],
  cyclesEnabled = false,
  extra: WidgetKind[] = [],
  droppable = true,
) {
  const project = { project: { cyclesEnabled } } as unknown as ProjectDetail;
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={{ dashboards, common, sections }}
        timeZone="UTC"
      >
        <AddWidgetPanel
          kinds={offeredKinds([...CORE_WIDGETS, ...extra], project)}
          addedTypes={addedTypes}
          dragging={false}
          droppable={droppable}
          onAdd={(kind) => calls.push(`add:${kind.type}`)}
          onDragStart={(kind) => calls.push(`drag:${kind.type}`)}
          onDragEnd={() => calls.push('dragend')}
          onUndo={() => calls.push('undo')}
          onClose={() => calls.push('close')}
        />
      </NextIntlClientProvider>,
    ),
  );
}

function button(text: string) {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  assert.ok(found, `no button with "${text}"`);
  return found;
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/project/TEST/dashboards',
  });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  calls = [];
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

describe('AddWidgetPanel', () => {
  it('lets each widget be dragged, counts the copies and takes the last one back', () => {
    render([]);
    assert.ok(document.body.textContent?.includes('Nothing added yet'));
    assert.equal(document.body.textContent?.includes(dashboards.addPanel.undo), false);
    const rows = document.querySelectorAll('[draggable="true"]');
    assert.equal(rows.length, 13);

    render(['burnup', 'pulse', 'burnup']);
    const burnup = [...rows].find((r) => r.textContent?.includes(dashboards.widgets.burnup.label));
    assert.ok(burnup?.textContent?.includes('Added 2'));
    assert.ok(document.body.textContent?.includes('3 widgets added'));
    act(() => button(dashboards.addPanel.undo).click());
    assert.deepEqual(calls, ['undo']);
  });

  it('adds a widget on a click and on Enter, and moves between the widgets with the arrows', () => {
    render([]);
    const rows = [...document.querySelectorAll<HTMLElement>('[role="button"][draggable="true"]')];
    const burnup = rows.find((r) => r.textContent?.includes(dashboards.widgets.burnup.label));
    act(() => burnup?.click());
    const key = (target: Element, name: string) =>
      act(() => {
        target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true }));
      });
    key(rows[0]!, 'Enter');
    assert.deepEqual(calls, ['add:burnup', `add:${CORE_WIDGETS[0]!.type}`]);

    const search = document.querySelector('input');
    assert.ok(search);
    search.focus();
    key(search, 'ArrowDown');
    assert.equal(document.activeElement, rows[0]);
    key(rows[0]!, 'ArrowUp');
    assert.equal(document.activeElement, search);
  });

  it('offers only the click while the grid takes no drop', () => {
    render([]);
    assert.ok(document.body.textContent?.includes(dashboards.addPanel.description));

    render([], false, [], false);
    const text = document.body.textContent ?? '';
    assert.ok(text.includes(dashboards.addPanel.descriptionClick));
    assert.equal(text.includes(dashboards.addPanel.description), false);
    assert.equal(document.querySelectorAll('[draggable="true"]').length, 0);
    const burnup = [...document.querySelectorAll<HTMLElement>('[role="button"]')].find((r) =>
      r.textContent?.includes(dashboards.widgets.burnup.label),
    );
    act(() => burnup?.click());
    assert.deepEqual(calls, ['add:burnup']);
  });

  it('offers the cycle widgets only to a project with cycles on', () => {
    render([]);
    let text = document.body.textContent ?? '';
    assert.equal(text.includes(dashboards.widgetGroups.cycles), false);
    assert.equal(text.includes(dashboards.widgets.velocity.label), false);

    render([], true);
    assert.equal(document.querySelectorAll('[draggable="true"]').length, 17);
    text = document.body.textContent ?? '';
    assert.ok(text.includes(dashboards.widgets.velocity.label));
    assert.ok(text.includes(dashboards.widgets.cycle_people.label));
    assert.ok(text.includes(dashboards.widgets.cycle_time.label));
    assert.ok(text.includes(dashboards.widgets.active_cycle.label));
    assert.equal(text.includes(dashboards.widgets.team_velocity.label), false);
  });

  it('opens the note on the plans that have a locked widget when it is picked, and adds nothing', () => {
    render([], false, [LOCKED]);
    const row = [...document.querySelectorAll<HTMLElement>('[draggable]')].find((r) =>
      r.textContent?.includes(dashboards.widgets.report_flow.label),
    );
    assert.equal(row?.getAttribute('draggable'), 'false');
    assert.equal(row?.getAttribute('aria-expanded'), 'false');
    assert.equal(document.body.textContent?.includes(sections.previews.availableOn.team), false);

    act(() => row?.click());
    assert.deepEqual(calls, []);
    assert.equal(row?.getAttribute('aria-expanded'), 'true');
    assert.ok(document.body.textContent?.includes(sections.previews.availableOn.team));
    assert.ok(document.querySelector('a[href*="utm_campaign=dashboard-widgets"]'));

    act(() => row?.click());
    assert.equal(document.body.textContent?.includes(sections.previews.availableOn.team), false);
  });

  it('names the plan of a locked widget that is above its feature', () => {
    render([], false, [{ ...LOCKED, type: 'report_forecast', lockedPlan: 'pro' }]);
    const row = [...document.querySelectorAll<HTMLElement>('[draggable]')].find((r) =>
      r.textContent?.includes(dashboards.widgets.report_forecast.label),
    );

    act(() => row?.click());
    assert.ok(document.body.textContent?.includes(sections.previews.availableOn.pro));
    assert.equal(document.body.textContent?.includes(sections.previews.availableOn.team), false);
  });
});
