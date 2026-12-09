import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import common from '../../../messages/en/common.json';
import { cloudMessages } from '../messages';

const globals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

const issue = { id: 9, identifier: 'MKT-1', title: 'Release date' } as IssueWithWatchers;

function projectWith(aiAgentsRead: boolean): ProjectDetail {
  return {
    project: { ref: 'team.MKT' },
    viewer: { role: 'member' },
    permissions: { ai_agents: { read: aiAgentsRead } },
  } as unknown as ProjectDetail;
}

let dom: JSDOM;
let root: Root;
let previous: Map<string, PropertyDescriptor | undefined>;
let posted: string[];

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'http://web.test/' });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  posted = [];
  previous = new Map(globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of globals) {
    let value: unknown = dom.window[key as keyof typeof dom.window];
    if (key === 'IS_REACT_ACT_ENVIRONMENT') value = true;
    if (key === 'fetch') {
      value = async (input: RequestInfo | URL, init?: RequestInit) => {
        posted.push(`${init?.method ?? 'GET'} ${String(input)}`);
        return Response.json({
          summary: '**Decision so far** — Ship Friday.',
          agentName: 'Scribe',
        });
      };
    }
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const key of globals) {
    const descriptor = previous.get(key);
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function show(project: ProjectDetail, comments: number) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(qk.feedCounts(issue.id), { all: comments, comments, history: 0, worklog: 0 });
  const { default: IssueThreadSummary } = await import('./IssueThreadSummary');
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, ...cloudMessages }} timeZone="UTC">
          <IssueThreadSummary project={project} issue={issue} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
}

const buttonNamed = (name: string) =>
  [...document.querySelectorAll('button')].find((button) => button.textContent === name);

describe('IssueThreadSummary', () => {
  it('asks for the summary on the click and shows it with the agent that wrote it', async () => {
    await show(projectWith(true), 4);
    assert.ok(document.body.textContent?.includes('4 comments'));

    await act(async () => buttonNamed('Summarize')!.click());
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    assert.deepEqual(posted, ['POST http://api.test/issues/9/thread-summary']);
    assert.ok(document.body.textContent?.includes('Ship Friday.'));
    assert.ok(document.body.textContent?.includes('Written by Scribe.'));
    assert.ok(buttonNamed('Summarize again'));
  });

  it('stays off the page for a short thread', async () => {
    await show(projectWith(true), 2);
    assert.equal(document.body.textContent, '');
  });

  it('stays off the page for a member who may not use the AI agents', async () => {
    await show(projectWith(false), 10);
    assert.equal(document.body.textContent, '');
  });
});
