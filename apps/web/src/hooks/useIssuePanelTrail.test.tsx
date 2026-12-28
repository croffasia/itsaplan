import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useIssuePanelTrail } from './useIssuePanelTrail';

const replacedGlobals = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let trail: ReturnType<typeof useIssuePanelTrail>;

function Probe({ openIssueId }: { openIssueId: number | null }) {
  trail = useIssuePanelTrail(openIssueId);
  return null;
}

const show = (openIssueId: number | null) =>
  act(async () => root.render(<Probe openIssueId={openIssueId} />));

// The panel opens `issueId` from the issue it shows, as ShellOverlays does.
async function openFromPanel(issueId: number) {
  await act(async () => trail.leaving(issueId));
  await show(issueId);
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
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useIssuePanelTrail', () => {
  it('goes back along the issues opened from the panel', async () => {
    await show(1);
    assert.equal(trail.back, null);

    await openFromPanel(2);
    await openFromPanel(3);
    assert.ok(trail.back);

    await show(2);
    assert.ok(trail.back);
    await show(1);
    assert.equal(trail.back, null);
  });

  it('adds a step once when the panel is asked twice for the same issue', async () => {
    await show(1);
    await act(async () => {
      trail.leaving(2);
      trail.leaving(2);
    });
    await show(2);

    await show(1);
    assert.equal(trail.back, null);
  });

  it('starts again when the issue changes another way', async () => {
    await show(1);
    await openFromPanel(2);

    await show(5);
    assert.equal(trail.back, null);

    await openFromPanel(6);
    await show(null);
    assert.equal(trail.back, null);
  });
});
