import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import documents from '../../../../messages/en/documents.json';
import inbox from '../../../../messages/en/inbox.json';
import issue from '../../../../messages/en/issue.json';
import InboxDetailHeader from './InboxDetailHeader';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let dom: JSDOM;
let root: Root;
let backCalls: number;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

function render({
  projectKey = 'acme.TEST',
  projectId = 1 as number | null,
  teamRef = undefined as string | undefined,
  documentTeamId = null as number | null,
  issueSeq = 42 as number | null,
  issueCommentId = null as number | null,
  documentId = null as number | null,
  documentTitle = null as string | null,
  joinRequestId = null as number | null,
  isMobile = false,
} = {}) {
  act(() =>
    root.render(
      <PathParamsContext.Provider value={{ workspaceSlug: 'one' }}>
        <NextIntlClientProvider locale="en" messages={{ documents, inbox, issue }} timeZone="UTC">
          <InboxDetailHeader
            refs={{ project: projectKey, team: teamRef }}
            notification={{
              type: 'assigned',
              projectId,
              documentTeamId,
              issueSeq,
              issueCommentId,
              documentId,
              documentTitle,
              joinRequestId,
              initiativeId: null,
              initiativeTitle: null,
              extensionId: null,
              extensionTitle: null,
            }}
            isMobile={isMobile}
            onBack={() => {
              backCalls += 1;
            }}
          />
        </NextIntlClientProvider>
      </PathParamsContext.Provider>,
    ),
  );
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/acme/TEST/inbox',
  });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  backCalls = 0;
  const { createRoot } = await import('react-dom/client');
  const element = document.querySelector('#root');
  assert.ok(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('InboxDetailHeader', () => {
  it('offers a keyboard-accessible full-page link on desktop', () => {
    render();
    const link = document.querySelector('a');
    assert.ok(link);
    assert.equal(link.getAttribute('href'), '/one/acme/issue/TEST-42');
    assert.equal(link.getAttribute('aria-label'), issue.openAsPage);
    assert.equal(link.getAttribute('title'), issue.openAsPage);
    assert.equal(link.tabIndex, 0);
    assert.equal(link.getAttribute('target'), null);
    assert.equal(document.querySelector('button'), null);
    assert.ok(document.querySelector('#root')?.textContent?.includes('TEST-42'));
  });

  it('keeps the mobile back action separate from the full-page link', () => {
    render({ isMobile: true });
    const back = document.querySelector('button');
    assert.ok(back);
    assert.equal(back.textContent, inbox.backToList);
    act(() => back.click());
    assert.equal(backCalls, 1);
    assert.equal(document.querySelector('a')?.getAttribute('href'), '/one/acme/issue/TEST-42');
  });

  it('updates the destination when another notification is selected', () => {
    render();
    render({ issueSeq: 73 });
    assert.equal(document.querySelector('a')?.getAttribute('href'), '/one/acme/issue/TEST-73');
    assert.ok(document.querySelector('#root')?.textContent?.includes('TEST-73'));
    assert.equal(backCalls, 0);
  });

  it('opens the page of a comment notification at the comment', () => {
    render({ issueCommentId: 7 });
    assert.equal(
      document.querySelector('a')?.getAttribute('href'),
      '/one/acme/issue/TEST-42#comment-7',
    );
    assert.ok(document.querySelector('#root')?.textContent?.includes('TEST-42'));
  });

  it('uses the canonical route builder for project keys', () => {
    render({ projectKey: '12.R&D', issueSeq: 9 });
    assert.equal(document.querySelector('a')?.getAttribute('href'), '/one/12/issue/R%26D-9');
  });

  it('names a document by its title and links to its page', () => {
    render({ issueSeq: null, documentId: 12, documentTitle: 'Plan' });
    assert.equal(document.querySelector('a')?.getAttribute('href'), '/one/acme/TEST/docs/12');
    assert.ok(document.querySelector('#root')?.textContent?.includes('Plan'));
    render({ issueSeq: null, documentId: 12, documentTitle: ' ' });
    assert.ok(document.querySelector('#root')?.textContent?.includes(documents.untitled));
  });

  it("links a page of a team's own Docs and of the workspace's under Home", () => {
    const page = { projectId: null, issueSeq: null, documentId: 12, documentTitle: 'Plan' };
    render({ ...page, documentTeamId: 3, teamRef: 'ops' });
    assert.equal(document.querySelector('a')?.getAttribute('href'), '/one/-/docs/team/ops/12');
    render({ ...page, documentTeamId: 3 });
    assert.equal(document.querySelector('a'), null);
    render(page);
    assert.equal(document.querySelector('a')?.getAttribute('href'), '/one/-/docs/workspace/12');
  });

  it('names a request to join and links nowhere', () => {
    render({ projectId: null, issueSeq: null, joinRequestId: 5 });
    assert.ok(document.querySelector('#root')?.textContent?.includes(inbox.joinRequest.label));
    assert.equal(document.querySelector('a'), null);
  });
});
