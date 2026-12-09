import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import type { ChatStatus } from '@/hooks/useAgentChat';
import common from '../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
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
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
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
  projects: [],
} as unknown as AiAgent;

async function renderPanel(
  status: ChatStatus,
  {
    onSend = () => {},
    onStop = () => {},
  }: { onSend?: (text: string) => void; onStop?: () => void } = {},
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
        />
      </NextIntlClientProvider>,
    ),
  );
}

const { send: SEND, stop: STOP } = common.agentChat;
const labels = () => Array.from(document.querySelectorAll('button'), (b) => b.textContent);
const button = (label: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent === label);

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
});
