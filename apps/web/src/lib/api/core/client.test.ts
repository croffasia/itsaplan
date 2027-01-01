import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { SHARED_DRAFTS_CACHE } from '@/utils/sharedDrafts';
import { readStoredChat, writeStoredChat } from '@/utils/storedChat';
import { markSignedIn, request } from './client';

// A 401 means the session behind the cookie is gone. The browser signs out and leaves for
// the expired screen. On the way it drops its push subscription, so the ended session's
// notifications stop reaching it, and the stored chats and shares, which the next user would see.

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'Event',
  'fetch',
];

let dom: JSDOM;
let originals: Map<string, PropertyDescriptor | undefined>;
let navigations: number;
let paths: string[];
let unsubscribed: boolean;

function setGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

beforeEach(() => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  navigations = 0;
  paths = [];
  unsubscribed = false;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => {
    if (error.message.includes('navigation')) navigations++;
  });
  dom = new JSDOM('<!doctype html>', { url: 'https://planner.test/acme/MKT', virtualConsole });
  const subscription = {
    endpoint: 'https://push.example.test/1',
    unsubscribe: async () => (unsubscribed = true),
  };
  const pushManager = { getSubscription: async () => subscription };
  Object.assign(dom.window, { PushManager: class {} });
  setGlobal('window', dom.window);
  setGlobal('document', dom.window.document);
  setGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager }) } });
  setGlobal('localStorage', dom.window.localStorage);
  setGlobal('sessionStorage', dom.window.sessionStorage);
  setGlobal('Event', dom.window.Event);
  setGlobal('fetch', async (input: string) => {
    const path = new URL(input).pathname;
    paths.push(path);
    if (path === '/api/auth/sign-out') {
      // The chat still on screen, whose turn has just ended.
      writeStoredChat('MKT', { agentId: 1, threadId: 't1', title: 'Budget' });
      return Response.json({ success: true });
    }
    return Response.json({ error: 'Authentication required' }, { status: 401 });
  });
  dom.window.localStorage.setItem('pushNotifications', 'on');
});

afterEach(() => {
  // endSession marks the client as signing out, which would mute the 401s of later files.
  markSignedIn();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  dom.window.close();
});

describe('an ended session', () => {
  it('drops the push subscription of this browser, its flag, the chats and the shares on the way out', async () => {
    const dropped: string[] = [];
    Object.defineProperty(dom.window, 'caches', {
      value: { delete: async (name: string) => dropped.push(name) },
    });
    await assert.rejects(request('/projects'));
    for (let i = 0; i < 20 && navigations === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    assert.deepEqual(paths, ['/projects', '/api/auth/sign-out']);
    assert.equal(unsubscribed, true);
    assert.equal(dom.window.localStorage.getItem('pushNotifications'), null);
    assert.equal(readStoredChat('MKT'), null);
    assert.deepEqual(dropped, [SHARED_DRAFTS_CACHE]);
    assert.equal(navigations, 1);
  });

  it('drops the unsent comments and the count on the app icon, and keeps unsaved pages', async () => {
    let badgeCleared = false;
    Object.assign(navigator, { clearAppBadge: async () => (badgeCleared = true) });
    localStorage.setItem(
      'itsaplan:comment-draft:u-ana:1:new',
      JSON.stringify({ body: 'half a reply', savedAt: Date.now() }),
    );
    localStorage.setItem('itsaplan:document-draft:u-ana:MKT:1', '{}');
    sessionStorage.setItem('document-steps:u-ana:MKT:1', '{}');

    await assert.rejects(request('/projects'));
    for (let i = 0; i < 20 && navigations === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    assert.equal(localStorage.getItem('itsaplan:comment-draft:u-ana:1:new'), null);
    assert.equal(localStorage.getItem('itsaplan:document-draft:u-ana:MKT:1'), '{}');
    assert.equal(sessionStorage.getItem('document-steps:u-ana:MKT:1'), '{}');
    assert.equal(badgeCleared, true);
  });

  it('leaves a sign-in screen open when a request there is refused', async () => {
    dom.reconfigure({ url: 'https://planner.test/login?expired=1' });
    await assert.rejects(request('/projects'));
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.deepEqual(paths, ['/projects']);
    assert.equal(navigations, 0);
  });
});
