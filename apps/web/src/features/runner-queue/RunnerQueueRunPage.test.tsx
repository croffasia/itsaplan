import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { SyncProvider } from '@/context/syncContext';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { qk } from '@/services/queryKeys';
import type { RunnerQueuePage, RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import issue from '../../../messages/en/issue.json';
import common from '../../../messages/en/common.json';
import teams from '../../../messages/en/teams.json';

it('shows the run its URL names, stops it while it works, names who stopped it, and hides it after access denial', async () => {
  const names = [
    'window',
    'document',
    'navigator',
    'Node',
    'NodeFilter',
    'DocumentFragment',
    'Element',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLFormElement',
    'HTMLSelectElement',
    'SVGElement',
    'ShadowRoot',
    'Event',
    'CustomEvent',
    'MutationObserver',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'ResizeObserver',
    'fetch',
    'IS_REACT_ACT_ENVIRONMENT',
  ] as const;
  const descriptors = new Map(
    names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'http://localhost',
    pretendToBeVisual: true,
  });
  const refreshing = Promise.withResolvers<void>();
  const refresh = Promise.withResolvers<Response>();
  let canceled = false;
  let denied = false;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const run: RunnerQueueRun = {
    id: 1,
    agentId: 1,
    username: 'runner',
    agentName: 'Runner',
    agentImage: null,
    kind: 'external',
    status: 'success',
    executionState: 'success',
    trigger: 'manual',
    prompt: 'Inspect task',
    output: 'Selected result',
    attempts: 1,
    lastError: null,
    createdAt: '2026-01-01T00:00:00Z',
    startedAt: null,
    receivedAt: null,
    finishedAt: null,
    nextAttemptAt: '2026-01-01T00:00:00Z',
    issueId: null,
    sequenceNumber: null,
    issueTitle: null,
    scheduleId: null,
    scheduleName: null,
    projectRef: 'team.RUN',
    initiator: null,
    startedBy: null,
    canceledBy: null,
    parentRun: null,
    rootRun: null,
    document: null,
    initiative: null,
    canReadSteps: true,
    runnerState: 'online',
    inputTokens: null,
    outputTokens: null,
  };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const method = init?.method ?? 'GET';
        if (method === 'POST' && url.pathname === '/agent-runs/1/cancel') {
          canceled = true;
          return Response.json({
            runId: run.id,
            status: 'canceled',
            output: run.output,
            error: null,
          });
        }
        if (
          method === 'GET' &&
          url.pathname === '/projects/team.RUN/agent-runs/queue' &&
          url.searchParams.get('runId') === '1'
        ) {
          if (denied) return Response.json({ error: 'Denied' }, { status: 403 });
          refreshing.resolve();
          return refresh.promise;
        }
        return Response.json(null);
      },
    },
  });
  for (const name of names) {
    if (name in dom.window)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
  }
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: dom.window.requestAnimationFrame.bind(dom.window),
    },
    cancelAnimationFrame: {
      configurable: true,
      value: dom.window.cancelAnimationFrame.bind(dom.window),
    },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const detailKey = [...qk.runnerQueue, '/projects/team.RUN', { page: 1, pageSize: 1, runId: 1 }];
  const page: RunnerQueuePage = {
    items: [run],
    total: 1,
    page: 1,
    pageSize: 1,
    queued: 0,
    running: 0,
    failed: 0,
  };
  client.setQueryData(detailKey, page);
  client.setQueryData([...qk.runTrace(1), null], null);
  const { default: RunnerQueueRunPage } = await import('./RunnerQueueRunPage');
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <SyncProvider>
            <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ issue, common, teams }}>
              <RelativeTimeProvider>
                <RunnerQueueRunPage
                  scope={{ api: '/projects/team.RUN', path: '/team/RUN/agents/queue' }}
                  runId={1}
                />
              </RelativeTimeProvider>
            </NextIntlClientProvider>
          </SyncProvider>
        </QueryClientProvider>,
      ),
    );
    assert.ok(document.body.textContent?.includes('Selected result'));
    const stopButton = () =>
      [...document.querySelectorAll('button')].find(
        (button) => button.textContent === 'Stop session',
      );
    assert.equal(stopButton(), undefined);
    await act(async () => {
      client.setQueryData(detailKey, {
        ...page,
        items: [{ ...run, status: 'pending', executionState: 'running' }],
      });
      await tick();
    });
    await act(async () => {
      stopButton()!.click();
      await refreshing.promise;
      await tick();
    });
    assert.ok(canceled);
    const pending = client.getQueryCache().find({ queryKey: detailKey })?.promise;
    assert.ok(pending);
    assert.ok(document.body.textContent?.includes('Selected result'));
    assert.ok(!document.body.textContent?.includes('Stopped by'));
    await act(async () => {
      const canceledBy = { name: 'Lead', image: null, agentUsername: 'lead' };
      refresh.resolve(
        Response.json({
          ...page,
          items: [{ ...run, status: 'canceled', executionState: 'canceled', canceledBy }],
        } satisfies RunnerQueuePage),
      );
      await pending;
      await tick();
    });
    assert.ok(document.body.textContent?.includes('Selected result'));
    assert.equal(stopButton(), undefined);
    assert.ok(document.body.textContent?.includes('Stopped by'));
    assert.ok(document.body.textContent?.includes('Lead'));
    await act(async () => {
      denied = true;
      await client.invalidateQueries({ queryKey: detailKey });
      await tick();
    });
    assert.equal(
      document.querySelector('[role="alert"]')?.textContent,
      issue.agentRuns.runNotFound,
    );
    assert.ok(!document.body.textContent?.includes('Selected result'));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
