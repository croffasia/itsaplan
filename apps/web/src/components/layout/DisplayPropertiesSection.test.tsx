import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueType } from '@/lib/api/endpoints/issueTypes';
import { defaultViewSettings, normalizeSavedDisplay } from '@/utils/viewSettings';
import display from '../../../messages/en/display.json';

it('toggles member fields independently and restores the saved Kanban choices by field id', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const { default: DisplayPropertiesSection } = await import('./DisplayPropertiesSection');
  const root = createRoot(document.getElementById('root')!);
  const fields = [
    { id: 1, fieldType: 'member', name: 'Reviewer', issueTypeId: null },
    { id: 2, fieldType: 'multi_member', name: 'QA', issueTypeId: null },
    { id: 3, fieldType: 'member', name: 'Reviewer', issueTypeId: 7 },
    { id: 4, fieldType: 'text', name: 'Notes', issueTypeId: null },
  ] as CustomField[];
  let settings = defaultViewSettings('kanban');
  const render = (customFields = fields) =>
    act(() =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ display }}>
          <DisplayPropertiesSection
            view="kanban"
            settings={settings}
            customFields={customFields}
            issueTypes={[{ id: 7, name: 'Bug' } as IssueType]}
            onChange={(patch) => {
              settings = normalizeSavedDisplay({ layout: 'kanban', ...settings, ...patch });
            }}
          />
        </NextIntlClientProvider>,
      ),
    );
  const chip = (name: string) =>
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent === name);
  try {
    render();
    assert.equal(chip('Notes'), undefined);
    for (const label of ['Reviewer', 'QA', 'Reviewer · Bug']) {
      assert.equal(chip(label)?.getAttribute('aria-pressed'), 'false');
      act(() => chip(label)!.click());
      render();
      assert.equal(chip(label)?.getAttribute('aria-pressed'), 'true');
    }
    act(() => chip('Reviewer')!.click());
    render();
    assert.deepEqual(settings.properties, [
      ...defaultViewSettings('kanban').properties,
      'cf:2',
      'cf:3',
    ]);
    render([{ ...fields[1], name: 'Testers' }]);
    assert.equal(chip('Testers')?.getAttribute('aria-pressed'), 'true');
    assert.equal(chip('Reviewer · Bug'), undefined);
    render([{ ...fields[1], fieldType: 'text' }]);
    assert.equal(chip('QA'), undefined);
    render([]);
    assert.equal(chip('Testers'), undefined);
  } finally {
    act(() => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
