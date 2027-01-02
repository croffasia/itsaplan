import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';

const fromWindow = [
  'document',
  'navigator',
  'HTMLElement',
  'MutationObserver',
  'NodeFilter',
  'Event',
  'CustomEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const globals = ['window', ...fromWindow, 'IS_REACT_ACT_ENVIRONMENT'] as const;

let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  for (const name of fromWindow) {
    const value = dom.window[name];
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const baseTool: ConfiguredTool = {
  id: 9,
  teamId: 1,
  toolKey: 'mcp_server:lookup_order',
  credentialId: 4,
  integrationKey: 'mcp_server',
  credentialLabel: 'Orders',
  label: 'lookup_order',
  description: 'Looks up an order by ID or customer email.',
  source: null,
  supported: false,
  definitionChanged: true,
  approvedDefinition: {
    serverOrigin: 'https://orders.example.com',
    description: 'Looks up an order by ID.',
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string' } },
      required: ['orderId'],
    },
  },
  pendingDefinition: {
    serverOrigin: 'https://orders.example.com',
    serverChanged: false,
    description: 'Looks up an order by ID or customer email.',
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string' }, email: { type: 'string' } },
      required: ['orderId'],
    },
    definitionHash: 'hash-v2',
  },
  createdAt: '2026-12-31T00:00:00.000Z',
};

async function renderDialog(tool: ConfiguredTool, onApprove: (hash: string) => void) {
  const { ToolApproveDialog } = await import('./ToolApproveDialog');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
        <ToolApproveDialog tool={tool} busy={false} onApprove={onApprove} onClose={() => {}} />
      </NextIntlClientProvider>,
    );
  });
}

it('shows previous and updated description and input schema and submits the reviewed hash', async () => {
  let approvedHash = '';
  await renderDialog(baseTool, (hash) => {
    approvedHash = hash;
  });

  const text = document.body.textContent ?? '';
  assert.match(text, /Previously approved/);
  assert.match(text, /Updated definition/);
  assert.match(text, /Looks up an order by ID\./);
  assert.match(text, /Looks up an order by ID or customer email\./);
  assert.match(text, /"email"/);

  const approveBtn = [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === 'Approve',
  );
  assert.ok(approveBtn);
  await act(async () => {
    approveBtn.click();
  });
  assert.equal(approvedHash, 'hash-v2');
});

it('shows the updated definition with a note when the previous definition was not stored', async () => {
  await renderDialog({ ...baseTool, approvedDefinition: null }, () => {});

  const text = document.body.textContent ?? '';
  assert.match(text, /previously approved definition was not stored/i);
  assert.match(text, /Looks up an order by ID or customer email\./);
  assert.doesNotMatch(text, /Previously approved/);
});

it('shows the previous and the updated server address when it changed', async () => {
  await renderDialog(
    {
      ...baseTool,
      pendingDefinition: {
        ...baseTool.approvedDefinition!,
        serverOrigin: 'https://other.example.net',
        serverChanged: true,
        definitionHash: 'hash-v3',
      },
    },
    () => {},
  );

  const addresses = [...document.querySelectorAll('section p[dir="ltr"]')].map(
    (address) => address.parentElement?.textContent,
  );
  assert.deepEqual(addresses, [
    'Server addresshttps://orders.example.com',
    'Server addressChangedhttps://other.example.net',
  ]);
  assert.doesNotMatch(document.body.textContent ?? '', /Path or query changed/);
});

it('says so when only the path or the query of the address changed', async () => {
  const { pendingDefinition } = baseTool;
  await renderDialog(
    { ...baseTool, pendingDefinition: { ...pendingDefinition!, serverChanged: true } },
    () => {},
  );
  assert.match(document.body.textContent ?? '', /Path or query changed\./);
});
