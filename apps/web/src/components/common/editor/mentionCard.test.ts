import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import type { StateType } from '@/lib/api/endpoints/columns';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { openIssuesOf, pressedMention } from './mentionCard';

let dom: JSDOM;
let originalElement: PropertyDescriptor | undefined;

beforeEach(() => {
  originalElement = Object.getOwnPropertyDescriptor(globalThis, 'Element');
  dom = new JSDOM(
    '<div id="root"><p>Ask <span data-mention="Ada.L" class="mention"><b>@Ada.L</b></span>' +
      ' or read <a href="https://example.com">the docs</a></p></div>' +
      '<span id="outside" data-mention="bob">@bob</span>',
  );
  Object.defineProperty(globalThis, 'Element', { configurable: true, value: dom.window.Element });
});

afterEach(() => {
  dom.window.close();
  if (originalElement) Object.defineProperty(globalThis, 'Element', originalElement);
  else Reflect.deleteProperty(globalThis, 'Element');
});

describe('pressedMention', () => {
  // A plain left press on the chip in read-only text; each case changes one thing.
  const press = { target: '[data-mention]', editable: false, focused: false, event: {} };
  for (const { name, handle, ...changed } of [
    { name: 'read-only text', handle: 'Ada.L' },
    { name: 'read-only text with focus', handle: 'Ada.L', focused: true },
    { name: 'editable text without focus', handle: 'Ada.L', editable: true },
    { name: 'an element inside the chip', handle: 'Ada.L', target: 'b' },
    { name: 'text being edited', handle: null, editable: true, focused: true },
    { name: 'a Ctrl press', handle: null, event: { ctrlKey: true } },
    { name: 'a Cmd press', handle: null, event: { metaKey: true } },
    { name: 'a Shift press', handle: null, event: { shiftKey: true } },
    { name: 'a middle button press', handle: null, event: { button: 1 } },
    { name: 'a right button press', handle: null, event: { button: 2 } },
    { name: 'plain text', handle: null, target: 'p' },
    { name: 'a link', handle: null, target: 'a' },
    { name: 'a chip outside the editor', handle: null, target: '#outside' },
  ]) {
    it(`on ${name} gives ${handle ?? 'nothing'}`, () => {
      const { target, editable, focused, event: init } = { ...press, ...changed };
      const document = dom.window.document;
      const view = { dom: document.getElementById('root')!, editable, hasFocus: () => focused };
      const event = new dom.window.MouseEvent('mousedown', { bubbles: true, button: 0, ...init });
      document.querySelector(target)!.dispatchEvent(event);
      assert.equal(pressedMention(event, view)?.dataset.mention ?? null, handle);
    });
  }
});

describe('openIssuesOf', () => {
  const states: StateType[] = ['backlog', 'unstarted', 'started', 'completed', 'canceled'];
  const project = {
    columns: states.map((stateType, index) => ({ id: index + 1, stateType })),
    // Every person has one issue in every state, and one more is nobody's.
    issues: [
      ...['ada', 'bob'].flatMap((userId, person) =>
        states.map((_, index) => ({
          id: person * 10 + index + 1,
          columnId: index + 1,
          assigneeUserId: userId,
        })),
      ),
      { id: 99, columnId: 1, assigneeUserId: null },
    ] as unknown as Issue[],
  } as ProjectDetail;

  for (const { userId, ids } of [
    { userId: 'ada', ids: [1, 2, 3] },
    { userId: 'bob', ids: [11, 12, 13] },
    { userId: 'eve', ids: [] },
  ]) {
    it(`lists the open issues of ${userId}`, () => {
      assert.deepEqual(
        openIssuesOf(project, userId).map((issue) => issue.id),
        ids,
      );
    });
  }
});
