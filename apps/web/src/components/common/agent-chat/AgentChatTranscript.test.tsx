import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { MessageScrollerProvider } from '@/components/ui/message-scroller';
import type { ChatMessage } from '@/hooks/useAgentChat';
import common from '../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'Event',
  'MutationObserver',
  'getComputedStyle',
  'ResizeObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

const reply: ChatMessage = {
  id: 'a1',
  role: 'assistant',
  parts: [],
  createdAt: new Date(0).toISOString(),
};

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  // The transcript scrolls to its end on an animation frame.
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'http://localhost',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
  }
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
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

// What the reply that waits for its first event says it is doing.
async function waitingLabel(invoked: boolean) {
  const { AgentChatTranscript } = await import('./AgentChatTranscript');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }}>
        <MessageScrollerProvider>
          <AgentChatTranscript
            agentName="Bot"
            agentImage={null}
            messages={[reply]}
            status="queued"
            activeTool={null}
            pending={[]}
            onRemovePending={() => {}}
            invoked={invoked}
          />
        </MessageScrollerProvider>
      </NextIntlClientProvider>,
    ),
  );
  return document.querySelector('[role="status"]')?.textContent;
}

describe('AgentChatTranscript', () => {
  it('does not wait for a runner when the agent has an endpoint', async () => {
    assert.equal(await waitingLabel(true), common.agentChat.waitingForAgent);
  });

  it('waits for the runner of an agent without an endpoint', async () => {
    assert.equal(await waitingLabel(false), common.agentChat.waitingForRunner);
  });
});
