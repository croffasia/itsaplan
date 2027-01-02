import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { toast, type ToastT } from 'sonner';
import common from '../../../messages/en/common.json';
import CodeBlock from './CodeBlock';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let copied: string[];
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  copied = [];
  toast.dismiss();
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://192.168.1.20' });
  // A page served over plain http: the browser leaves navigator.clipboard undefined and
  // only the selection copy command works.
  dom.window.document.execCommand = (command: string) => {
    const field = dom.window.document.querySelector('textarea');
    if (command !== 'copy' || !field) return false;
    copied.push(field.value);
    return true;
  };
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
  toast.dismiss();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('copies the snippet without the Clipboard API and says so', async () => {
  const code = 'claude mcp add --transport http planner http://192.168.1.20/mcp';
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common }} timeZone="UTC">
        <CodeBlock code={code} />
      </NextIntlClientProvider>,
    ),
  );

  await act(async () => {
    document.querySelector<HTMLButtonElement>(`button[aria-label="${common.copy}"]`)!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  assert.deepEqual(copied, [code]);
  const shown = toast
    .getToasts()
    .filter((one): one is ToastT => !('dismiss' in one))
    .map((one) => ({ type: one.type, title: one.title }));
  assert.deepEqual(shown, [{ type: 'success', title: common.copied }]);
});
