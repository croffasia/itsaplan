import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import newProject from '../../messages/en/newProject.json';
import { toggleInclude, type CopyGroup } from '@/utils/copyOptions';
import { useCopyColumns } from './useCopyColumns';

const replacedGlobals = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'];

let dom: JSDOM;
let root: Root;
let saved: Map<string, PropertyDescriptor | undefined>;
let columns: CopyGroup[][];

function Probe() {
  columns = useCopyColumns();
  return null;
}

function setGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

beforeEach(async () => {
  saved = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><html><body></body></html>');
  setGlobal('window', dom.window);
  setGlobal('document', dom.window.document);
  setGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(dom.window.document.body);
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ newProject }}>
        <Probe />
      </NextIntlClientProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const nothing = {
  states: false,
  issueTypes: false,
  labels: false,
  customFields: false,
  issueTemplates: false,
  configuration: false,
  actions: false,
  schedules: false,
  webhooks: false,
  agents: false,
  views: false,
  dashboards: false,
  documents: false,
};

describe('useCopyColumns', () => {
  it('checks what a dashboard names when dashboards are checked', () => {
    assert.deepEqual(toggleInclude(columns, nothing, 'dashboards', true), {
      ...nothing,
      dashboards: true,
      states: true,
      issueTypes: true,
      labels: true,
      customFields: true,
    });
  });

  it('checks the custom fields an action condition names when actions are checked', () => {
    assert.equal(toggleInclude(columns, nothing, 'actions', true).customFields, true);
  });
});
