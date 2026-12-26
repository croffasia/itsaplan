import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import auth from '../../../../messages/en/auth.json';
import { qk } from '@/services/queryKeys';
import AuthHttpsGate from './AuthHttpsGate';

const replacedGlobals = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://192.168.1.10:3001' });
  const values = [dom.window, dom.window.document, true];
  replacedGlobals.forEach((name, index) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: values[index],
    }),
  );
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  dom.window.close();
});

async function render({ httpsRequired, secure }: { httpsRequired: boolean; secure: boolean }) {
  Object.defineProperty(dom.window, 'isSecureContext', { value: secure });
  const client = new QueryClient();
  client.setQueryDefaults(qk.authConfig, { staleTime: Infinity });
  client.setQueryData(qk.authConfig, { httpsRequired });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ auth }} timeZone="UTC">
          <AuthHttpsGate>the form</AuthHttpsGate>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  return document.querySelector('#root')!.textContent ?? '';
}

describe('the sign-in screens over plain HTTP', () => {
  it('ask for HTTPS where the browser would drop the session', async () => {
    const text = await render({ httpsRequired: true, secure: false });
    assert.match(text, /Sign-in needs HTTPS/);
    assert.doesNotMatch(text, /the form/);
  });

  it('show the form over HTTPS and on localhost', async () => {
    assert.equal(await render({ httpsRequired: true, secure: true }), 'the form');
  });

  it('show the form where the session cookie is not Secure', async () => {
    assert.equal(await render({ httpsRequired: false, secure: false }), 'the form');
  });
});
