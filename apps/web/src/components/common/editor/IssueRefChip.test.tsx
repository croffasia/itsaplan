import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import * as navigation from 'next/navigation';
import * as auth from '@/lib/auth-client';
import type { SharedDocumentIssue } from '@/lib/api/endpoints/share';
import { IssueRefsProvider } from '@/context/issueRefs';
import { IssuePanelOpenerCtx } from '@/context/issuePanelContext';
import type { ShellContext } from '@/context/shellContext';
import ShellProvider from '@/context/ShellProvider';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let restoreSession: () => void;
let restoreParams: () => void;
let originalFetch: typeof fetch;
let requests: string[];
let IssueRefChip: (typeof import('./IssueRefChip'))['default'];

const issue = (sequence: number): SharedDocumentIssue => ({
  id: sequence + 100,
  sequence,
  title: `Issue ${sequence}`,
  state: { name: 'In Progress', color: '#22c55e' },
});

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'https://planner.test' });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  ({ default: IssueRefChip } = await import('./IssueRefChip'));
  const session = spyOn(auth, 'useSession').mockReturnValue({
    data: null,
    isPending: false,
    error: null,
  } as ReturnType<typeof auth.useSession>);
  restoreSession = () => session.mockRestore();
  // Rendered outside the app router, which supplies the route's params and the router.
  const params = spyOn(navigation, 'useParams').mockReturnValue({});
  const router = spyOn(navigation, 'useRouter').mockReturnValue({} as never);
  restoreParams = () => {
    params.mockRestore();
    router.mockRestore();
  };
  originalFetch = globalThis.fetch;
  requests = [];
  globalThis.fetch = (async (input) => {
    requests.push(String(input));
    return Response.json(String(input).includes('/issues/') ? { id: 42 } : {});
  }) as typeof fetch;
  root = createRoot(document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  restoreSession();
  restoreParams();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('IssueRefChip on a share page', () => {
  it('shows the issues the share names and opens them under it', async () => {
    const shared = {
      issues: new Map([
        [1, issue(1)],
        [2, issue(2)],
      ]),
      href: (id: number) => `/share/document/tok?issue=${id}`,
    };
    const client = new QueryClient();
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <IssueRefsProvider refs={['share.MKT']} shared={shared}>
            <IssueRefChip projectRef="share.MKT" sequence={1} />
            <IssueRefChip projectRef="share.MKT" sequence={2} />
            <IssueRefChip projectRef="share.MKT" sequence={3} />
          </IssueRefsProvider>
        </QueryClientProvider>,
      ),
    );

    const chips = [...document.querySelectorAll('.issue-ref')].map((chip) => ({
      tag: chip.tagName,
      href: chip.getAttribute('href'),
      text: chip.textContent,
    }));
    assert.deepEqual(chips, [
      { tag: 'A', href: '/share/document/tok?issue=101', text: 'MKT-1Issue 1' },
      { tag: 'A', href: '/share/document/tok?issue=102', text: 'MKT-2Issue 2' },
      { tag: 'SPAN', href: null, text: 'MKT-3' },
    ]);
    assert.deepEqual(requests, []);
  });
});

describe('IssueRefChip in the issue side panel', () => {
  it("opens an issue of the panel's project in the panel", async () => {
    const opened: number[] = [];
    const shell = { project: { project: { ref: 'eng.ENG' } } } as unknown as ShellContext;
    await act(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <ShellProvider value={shell}>
            <IssuePanelOpenerCtx.Provider value={(id) => opened.push(id)}>
              <IssueRefsProvider refs={['eng.ENG']}>
                <IssueRefChip projectRef="eng.ENG" sequence={7} />
              </IssueRefsProvider>
            </IssuePanelOpenerCtx.Provider>
          </ShellProvider>
        </QueryClientProvider>,
      ),
    );

    const chip = document.querySelector('a.issue-ref')!;
    const click = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true });
    await act(async () => {
      chip.dispatchEvent(click);
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    assert.equal(click.defaultPrevented, true);
    assert.deepEqual(opened, [42]);
  });
});
