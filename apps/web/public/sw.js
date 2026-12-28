self.addEventListener('install', () => self.skipWaiting());

// Takes the open windows at once: navigate() works only on a window this worker controls.
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // The Push button in DevTools sends plain text.
    message = { body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "It's a Plan", {
      body: message.body,
      tag: message.tag,
      data: { url: message.url },
      icon: '/icon-192.png',
    }),
  );
});

// A page of this app only. Anything else opens the app's start page.
function appUrl(url) {
  if (typeof url !== 'string') return '/';
  try {
    const parsed = new URL(url, self.location.origin);
    return parsed.origin === self.location.origin ? parsed.href : '/';
  } catch {
    return '/';
  }
}

// A click allows one focus() or openWindow() in Chrome, so the window is chosen first: one
// this worker controls, which navigate() accepts, or else a new one.
async function openNotification(url) {
  const windows = await self.clients.matchAll({ type: 'window' });
  const open = windows.find((client) => client.focused) ?? windows[0];
  if (!open) {
    await self.clients.openWindow(url);
    return;
  }
  await open.focus();
  await open.navigate(url);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openNotification(appUrl(event.notification.data?.url)));
});

const SHARE_TARGET = '/issue/share-target';
const MAX_SHARE_BYTES = 50 * 1024 * 1024;
const MAX_DRAFTS = 3;

function openDraft(id) {
  return Response.redirect(new URL(SHARE_TARGET + '?draft=' + id, self.location.origin), 303);
}

// The operating system can omit Origin or send a null one, and so can a page on another site.
// Such a page can open the form with its own text, so only a press of Create makes the issue.
async function receiveShare(request) {
  const origin = request.headers.get('origin');
  if (
    (origin && origin !== 'null' && origin !== self.location.origin) ||
    !/^multipart\/form-data;/i.test(request.headers.get('content-type') ?? '')
  )
    return openDraft('error');

  // Allow room for the multipart headers. Native shares can omit Content-Length.
  if (Number(request.headers.get('content-length')) > MAX_SHARE_BYTES + 1024 * 1024)
    return openDraft('too-large');
  const form = await request.formData();
  let bytes = 0;
  let characters = 0;
  const fields = new Set();
  const files = [];
  const encoder = new TextEncoder();
  for (const [field, value] of form) {
    if (typeof value === 'string') {
      if (!['title', 'text', 'url'].includes(field) || fields.has(field)) return openDraft('error');
      fields.add(field);
      characters += value.length;
      if (characters > 50_000) return openDraft('too-long');
      bytes += encoder.encode(value).length;
    } else {
      if (field !== 'files') return openDraft('error');
      if (!value.name && !value.size) continue;
      files.push(value);
      bytes += value.size;
    }
    if (files.length > 10 || bytes > MAX_SHARE_BYTES) return openDraft('too-large');
  }
  if (!bytes) return openDraft('error');
  // A form with no file selected can still send an empty file part.
  form.delete('files');
  for (const file of files) form.append('files', file);

  // A share can open a new window before its page is listening. The page claims
  // this draft by id. Sweep any abandoned shares on the next one.
  const cache = await caches.open('itsaplan-share-target-v1');
  const waiting = [];
  for (const key of await cache.keys()) {
    const draft = await cache.match(key);
    if (Date.parse(draft?.headers.get('Expires')) > Date.now()) waiting.push(key);
    else await cache.delete(key);
  }
  for (const key of waiting.slice(0, 1 - MAX_DRAFTS)) await cache.delete(key);
  const id = crypto.randomUUID();
  const expires = new Date(Date.now() + 15 * 60_000).toUTCString();
  const key = self.location.origin + SHARE_TARGET + '/' + id;
  await cache.put(key, new Response(form, { headers: { Expires: expires } }));
  return openDraft(id);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'POST') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname !== SHARE_TARGET) return;
  event.respondWith(receiveShare(request).catch(() => openDraft('error')));
});
