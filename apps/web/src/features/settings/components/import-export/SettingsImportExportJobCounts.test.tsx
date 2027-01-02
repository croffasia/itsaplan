import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ImportJob } from '@/lib/api/endpoints/importExport';
import settings from '../../../../../messages/en/settings.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  for (const name of replacedGlobals) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: name === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[name as keyof Window],
    });
  }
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

const none = { created: 0, discovered: 0 };
const one = { created: 1, discovered: 1 };

async function render(found: Partial<ImportJob['counts']>) {
  const { default: SettingsImportExportJobCounts } =
    await import('./SettingsImportExportJobCounts');
  const counts: ImportJob['counts'] = {
    issue: one,
    comment: none,
    label: none,
    state: one,
    cycle: none,
    attachment: none,
    checklist: none,
    custom_field: none,
    issue_type: none,
    initiative: none,
    worklog: none,
    ...found,
  };
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ settings }} timeZone="UTC">
        <SettingsImportExportJobCounts counts={counts} />
      </NextIntlClientProvider>,
    ),
  );
}

const shows = (label: string) => document.body.textContent.includes(label);

describe('SettingsImportExportJobCounts', () => {
  it('leaves out cycles, checklists and custom fields a job found none of', async () => {
    await render({});

    assert.deepEqual(['Cycles', 'Checklists', 'Custom fields'].filter(shows), []);
  });

  it('shows them once the job has found any', async () => {
    await render({ cycle: one, checklist: one, custom_field: one });

    assert.deepEqual(['Cycles', 'Checklists', 'Custom fields'].filter(shows), [
      'Cycles',
      'Checklists',
      'Custom fields',
    ]);
  });
});
