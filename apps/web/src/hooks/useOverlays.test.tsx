import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { useOverlays } from './useOverlays';

const replacedGlobals = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let overlays: ReturnType<typeof useOverlays>;

function Probe() {
  overlays = useOverlays();
  return null;
}

const render = () =>
  act(async () =>
    root.render(
      <SearchParamsContext.Provider value={new URLSearchParams(window.location.search)}>
        <Probe />
      </SearchParamsContext.Provider>,
    ),
  );

async function open(...args: Parameters<typeof overlays.setOpenIssueId>) {
  overlays.setOpenIssueId(...args);
  await render();
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
  await render();
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useOverlays', () => {
  it('opens an issue in the side panel unless the dialog is asked for', async () => {
    await open(4);
    assert.equal(window.location.search, '?issue=4');
    assert.equal(overlays.issueInDialog, false);

    await open(5, { dialog: true });
    assert.equal(window.location.search, '?issue=5&issueMode=dialog');
    assert.equal(overlays.issueInDialog, true);
  });

  it('keeps the dialog for the next issue and drops it for the panel or on close', async () => {
    await open(4, { dialog: true });
    await open(5);
    assert.equal(overlays.openIssueId, 5);
    assert.equal(overlays.issueInDialog, true);

    await open(6, { dialog: false });
    assert.equal(window.location.search, '?issue=6');

    await open(7, { dialog: true });
    await open(null);
    assert.equal(window.location.search, '');
  });

  it('leaves the rest of the address alone', async () => {
    window.history.replaceState(null, '', '/home/discussions?open=issue-42');
    await open(4, { dialog: false });
    await open(null);
    assert.equal(window.location.search, '?open=issue-42');
  });
});
