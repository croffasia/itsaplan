import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { internalLinkClick } from './internalLinkClick';

let dom: JSDOM;
let original: PropertyDescriptor | undefined;

beforeEach(() => {
  dom = new JSDOM(
    '<!doctype html><div id="root"></div><a id="outside" href="/acme/HUB/docs/2">x</a>',
    {
      url: 'https://planner.test/acme/HUB/docs/1',
    },
  );
  original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
  Object.defineProperty(globalThis, 'Element', { configurable: true, value: dom.window.Element });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'window', original);
  else Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'Element');
  dom.window.close();
});

function click(href: string, init: MouseEventInit = {}, target?: Element) {
  const root = dom.window.document.getElementById('root')!;
  root.innerHTML = `<p><a href="${href}"><strong>link</strong></a></p>`;
  const event = new dom.window.MouseEvent('click', { button: 0, ...init });
  Object.defineProperty(event, 'target', { value: target ?? root.querySelector('strong') });
  return internalLinkClick(event, root);
}

describe('internalLinkClick', () => {
  it('opens a page of the app in place, keeping its query and hash', () => {
    assert.equal(click('/acme/HUB/docs/9#scope'), '/acme/HUB/docs/9#scope');
    assert.equal(click('https://planner.test/acme/issue/HUB-12'), '/acme/issue/HUB-12');
    assert.equal(click('/acme/HUB/initiatives/1'), '/acme/HUB/initiatives/1');
  });

  it('leaves other sites, files and modified clicks to the browser', () => {
    assert.equal(click('https://github.com/acme/HUB/docs/9'), null);
    assert.equal(click('/media/attachments/1/raw'), null);
    assert.equal(click('/protected-media/documents/1/a.png'), null);
    assert.equal(click('/acme/HUB/docs/9', { ctrlKey: true }), null);
    assert.equal(click('/acme/HUB/docs/9', { metaKey: true }), null);
    assert.equal(click('/acme/HUB/docs/9', { button: 1 }), null);
  });

  it('ignores a link outside the editor', () => {
    const outside = dom.window.document.getElementById('outside')!;
    assert.equal(click('/acme/HUB/docs/9', {}, outside), null);
  });
});
