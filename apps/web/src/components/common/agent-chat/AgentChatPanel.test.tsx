import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import type { ChatAttachment } from '@/lib/api/endpoints/agentChat';
import type { ChatStatus } from '@/hooks/useAgentChat';
import common from '../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'FileReader',
  'IS_REACT_ACT_ENVIRONMENT',
  'fetch',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    FileReader: { configurable: true, value: dom.window.FileReader },
    navigator: { configurable: true, value: { userAgent: '' } },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const agent = {
  name: 'Bot',
  kind: 'internal',
  chatEnabled: true,
  invocationUrl: null,
  lastSeenAt: null,
} as unknown as AiAgent;

async function renderPanel(
  status: ChatStatus,
  {
    onSend = () => {},
    onStop = () => {},
    projectKey,
  }: { onSend?: (text: string) => void; onStop?: () => void; projectKey?: string } = {},
) {
  const { AgentChatPanel } = await import('./AgentChatPanel');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }}>
        <AgentChatPanel
          agent={agent}
          messages={[]}
          status={status}
          activeTool={null}
          pending={[]}
          onSend={onSend}
          onStop={onStop}
          onRemovePending={() => {}}
          empty={<div />}
          projectKey={projectKey}
        />
      </NextIntlClientProvider>,
    ),
  );
}

const { send: SEND, stop: STOP } = common.agentChat;
const labels = () => Array.from(document.querySelectorAll('button'), (b) => b.textContent);
const button = (label: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent === label);

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

async function pressEnter() {
  const event = new dom.window.KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
  });
  await act(async () => document.querySelector('textarea')!.dispatchEvent(event));
}

async function type(text: string) {
  const textarea = document.querySelector('textarea')!;
  const setValue = Object.getOwnPropertyDescriptor(
    dom.window.HTMLTextAreaElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setValue.call(textarea, text);
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

describe('AgentChatPanel', () => {
  it('shows only the send button while the agent is idle', async () => {
    await renderPanel('ready');
    assert.ok(button(SEND));
    assert.equal(button(STOP), undefined);
  });

  it('puts the stop button in place of send while a reply waits or runs', async () => {
    for (const status of ['queued', 'streaming'] as const) {
      let stops = 0;
      await renderPanel(status, { onStop: () => void stops++ });
      assert.equal(button(SEND), undefined);
      await act(async () => button(STOP)!.click());
      assert.equal(stops, 1);
    }
  });

  it('stops a running reply on Escape, and leaves Escape alone while idle', async () => {
    const escape = () => {
      const event = new dom.window.KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      document.querySelector('textarea')!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    let stops = 0;
    await renderPanel('ready', { onStop: () => void stops++ });
    assert.equal(escape(), false);
    await renderPanel('streaming', { onStop: () => void stops++ });
    assert.equal(escape(), true);
    assert.equal(stops, 1);
  });

  it('brings send back before stop, and stop keeps its place once the message is queued', async () => {
    const sent: string[] = [];
    await renderPanel('streaming', { onSend: (text) => void sent.push(text) });
    await type('and the tests');
    assert.deepEqual(labels().slice(-2), [SEND, STOP]);
    await act(async () => button(SEND)!.click());
    assert.deepEqual(sent, ['and the tests']);
    assert.equal(labels().at(-1), STOP);
    assert.equal(button(SEND), undefined);
    assert.equal(document.activeElement, document.querySelector('textarea'));
  });

  // A message sent during an upload would leave without the file it was written about.
  it('holds the message until the attached file has uploaded', async () => {
    const uploaded: ChatAttachment = {
      id: 'att-1',
      filename: 'tasks.csv',
      contentType: 'text/csv',
      sizeBytes: 11,
      createdAt: '2026-12-30T00:00:00.000Z',
      url: '/chat-attachments/att-1/raw',
    };
    let finishUpload = () => {};
    globalThis.fetch = (() =>
      new Promise<Response>((resolve) => {
        finishUpload = () => resolve(Response.json(uploaded));
      })) as unknown as typeof fetch;
    const sent: string[] = [];
    await renderPanel('ready', { onSend: (text) => void sent.push(text), projectKey: 'MKT' });

    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new dom.window.File(['Task\nFirst'], 'tasks.csv', { type: 'text/csv' });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => input.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
    await settle();
    await type('Import these');
    await pressEnter();
    assert.deepEqual(sent, []);
    assert.equal(document.querySelector('textarea')!.value, 'Import these');
    assert.ok(document.body.textContent!.includes(common.agentChat.uploadingAttachment));
    assert.equal(button(SEND)!.disabled, true);

    finishUpload();
    await settle();
    assert.ok(!document.body.textContent!.includes(common.agentChat.uploadingAttachment));
    await pressEnter();
    assert.deepEqual(sent, ['Import these\n\n[file: "tasks.csv" (attachment id: att-1)]']);
  });
});
