import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRequestAlerts } from '@/cloud';
import { listNotifications } from '@/lib/api/endpoints/notifications';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { qk } from '@/services/queryKeys';
import {
  notificationEventText,
  notificationPath,
  notificationSubject,
} from '@/utils/inboxNotification';
import { homeInboxPath } from '@/utils/paths';
import type { RequestAlert } from '@/utils/requestAlerts';
import { revScope } from '@/utils/revScopes';
import {
  NOTIFICATION_SETTINGS_EVENT,
  isPushOnInThisBrowser,
  keepNotificationsAnswer,
  notificationsAnswered,
} from '@/utils/browserNotifications';
import { useApprovalAlerts } from './useApprovalAlerts';
import { useLiveRefresh } from './useLiveRefresh';
import { useNewRequests } from './useNewRequests';

// Desktop notifications are turned on per browser: the choice is stored in this
// browser's localStorage, next to the permission the browser keeps for the site. They
// stand down while push is on in this browser, which shows the items instead.
const STORAGE_KEY = 'desktopNotifications';
// How many of the newest items, read or not, each inbox change reads. When more new
// items than this arrive between two reads, the older ones are never shown.
const LATEST = 20;
// A tab with the app shell in front marks itself here every FRONT_BEAT_MS, so that a
// hidden tab shows nothing while the member uses the app in another tab. Screens outside
// the shell (account and team settings) have no inbox and do not mark.
const FRONT_KEY = 'desktopNotificationsFront';
const FRONT_BEAT_MS = 10_000;
const TAB = Math.random().toString(36).slice(2);
// An installed app window holds this Web Lock while the notifications are on, and while
// one does, the ordinary tabs of this browser show none, so a click opens the app window.
// The browser releases the lock when the window closes, crashes or is discarded, so no
// timer has to notice that it is gone.
const APP_LOCK = 'desktop-notifications-app';
const APP_WINDOW = '(display-mode: standalone)';

type DesktopNotificationsState = 'unsupported' | 'blocked' | 'push' | 'off' | 'on';

function readState(): DesktopNotificationsState {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (isPushOnInThisBrowser()) return 'push';
  let stored = false;
  try {
    stored = localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    // Storage unavailable (private mode): notifications stay off.
  }
  return stored && Notification.permission === 'granted' ? 'on' : 'off';
}

function subscribeState(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(NOTIFICATION_SETTINGS_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(NOTIFICATION_SETTINGS_EVENT, onChange);
  };
}

// The server render has no browser, so it reports the notifications as off.
export function useDesktopNotificationsState(): DesktopNotificationsState {
  return useSyncExternalStore(subscribeState, readState, () => 'off');
}

export async function setDesktopNotifications(on: boolean) {
  if (on && Notification.permission === 'default') await Notification.requestPermission();
  try {
    if (on && Notification.permission === 'granted') localStorage.setItem(STORAGE_KEY, 'on');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode): the state stays as it was.
  }
  // A request the browser leaves undecided (Edge's quiet request, a closed prompt) is no
  // answer to the strip in the app shell, so the strip stays.
  if (!on || Notification.permission !== 'default') keepNotificationsAnswer();
  window.dispatchEvent(new Event(NOTIFICATION_SETTINGS_EVENT));
}

// The server render reports the strip as answered, so it does not flash before the
// stored answer is read.
export function useDesktopNotificationsAnswered(): boolean {
  return useSyncExternalStore(subscribeState, notificationsAnswered, () => true);
}

export function setDesktopNotificationsAnswered() {
  keepNotificationsAnswer();
  window.dispatchEvent(new Event(NOTIFICATION_SETTINGS_EVENT));
}

const pageProbes = new WeakMap<Window, boolean>();

// Whether this page can show a notification itself. Chrome on Android, phone or tablet,
// shows one only from a service worker, and its Notification constructor throws a
// TypeError. Constructing one before the permission is granted shows nothing, so the probe
// runs only then; once it is granted, constructing one would show it, so Android is told
// by the user agent instead.
export function canShowFromPage(): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  const known = pageProbes.get(window);
  if (known !== undefined) return known;
  if (Notification.permission === 'granted') return !/Android/i.test(navigator.userAgent);
  let works = true;
  try {
    new Notification('').close();
  } catch (error) {
    works = !(error instanceof Error && error.name === 'TypeError');
  }
  pageProbes.set(window, works);
  return works;
}

function inFront() {
  return document.visibilityState === 'visible' && document.hasFocus();
}

function clearFront() {
  try {
    if (localStorage.getItem(FRONT_KEY)?.startsWith(`${TAB} `)) localStorage.removeItem(FRONT_KEY);
  } catch {
    // Storage unavailable: other tabs cannot see this one.
  }
}

function markFront() {
  if (!inFront()) return clearFront();
  try {
    localStorage.setItem(FRONT_KEY, `${TAB} ${Date.now()}`);
  } catch {
    // Storage unavailable: other tabs cannot see this one.
  }
}

// A tab moved into the app window, or back, changes its display mode without a reload.
function subscribeAppWindow(onChange: () => void) {
  const query = window.matchMedia(APP_WINDOW);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function readAppWindow() {
  return window.matchMedia(APP_WINDOW).matches;
}

async function appWindowOpen() {
  if (!('locks' in navigator)) return false;
  try {
    const { held } = await navigator.locks.query();
    return held?.some((lock) => lock.name === APP_LOCK) ?? false;
  } catch {
    return false;
  }
}

function anotherTabInFront() {
  try {
    const [tab, at] = (localStorage.getItem(FRONT_KEY) ?? '').split(' ');
    return tab !== TAB && Date.now() - Number(at) < FRONT_BEAT_MS * 3;
  } catch {
    return false;
  }
}

// Shows a desktop notification for each new inbox item and each request that came to wait for
// the member, from every project, while the app is open but not in front: a browser tab in
// the background, or a desktop shell that forwards the Notifications API. While it is on,
// both are kept up to date in a hidden tab. An inbox item is shown only when it is unread and
// was created after the newest item read since the notifications came on, so older items, an
// item marked unread again and one back from a snooze are not. Nothing is shown while the app
// shell is in front, in this tab or in another, and an ordinary tab shows nothing while an
// installed app window is open. Clicking a notification opens its item or request.
export function useDesktopNotifications() {
  const on = useDesktopNotificationsState() === 'on';
  const appWindow = useSyncExternalStore(subscribeAppWindow, readAppWindow, () => false);
  const router = useRouter();
  const te = useTranslations('inbox.event');
  const tDocuments = useTranslations('documents');
  const { data: projects } = useProjectsQuery();
  const { data: teams } = useTeamsQuery();
  const { data: workspaces } = useWorkspacesQuery();
  // The createdAt of the newest item read since the notifications came on ('' when the
  // member had none); null until the first read.
  const newest = useRef<string | null>(null);
  const onSince = useRef(0);

  useEffect(() => {
    if (!on) return;
    onSince.current = Date.now();
    markFront();
    const beat = setInterval(markFront, FRONT_BEAT_MS);
    window.addEventListener('focus', markFront);
    window.addEventListener('blur', markFront);
    window.addEventListener('pagehide', clearFront);
    document.addEventListener('visibilitychange', markFront);
    return () => {
      clearInterval(beat);
      window.removeEventListener('focus', markFront);
      window.removeEventListener('blur', markFront);
      window.removeEventListener('pagehide', clearFront);
      document.removeEventListener('visibilitychange', markFront);
      clearFront();
    };
  }, [on]);

  useEffect(() => {
    if (!on || !appWindow || !('locks' in navigator)) return;
    const done = new AbortController();
    // Shared: every open app window holds it, and each shows the notifications.
    navigator.locks
      .request(APP_LOCK, { mode: 'shared', signal: done.signal }, () => {
        // The callback runs in a task after the grant, so the abort may already be past.
        return new Promise<void>((release) => {
          if (done.signal.aborted) release();
          else done.signal.addEventListener('abort', () => release(), { once: true });
        });
      })
      .catch(() => {
        // Not granted (aborted first, or locks blocked): the tabs go on showing them.
      });
    return () => done.abort();
  }, [on, appWindow]);

  useLiveRefresh({
    scope: revScope.inboxAll,
    targets: [qk.notificationsLatest],
    enabled: on,
    background: true,
  });

  const { data: latest, dataUpdatedAt } = useQuery({
    queryKey: qk.notificationsLatest,
    queryFn: () => listNotifications({ limit: LATEST, filters: { includeSnoozed: true } }),
    enabled: on,
    select: (d) => d.items,
  });

  const show = useCallback(
    (alerts: Omit<RequestAlert, 'createdAt'>[]) => {
      // In front, here or in another tab, the app itself shows what is new.
      if (alerts.length === 0 || inFront() || anotherTabInFront()) return;
      const showAll = () => {
        for (const { tag, title, body, path } of alerts) {
          try {
            const shown = new Notification(title, { body, tag, icon: '/icon-192.png' });
            shown.onclick = () => {
              window.focus();
              if (path) router.push(path);
              shown.close();
            };
          } catch {
            // A browser that shows notifications only from a service worker (Chrome on
            // Android) throws here; the app still has the item.
          }
        }
      };
      if (appWindow) {
        showAll();
        return;
      }
      void appWindowOpen().then((open) => {
        if (!open) showAll();
      });
    },
    [appWindow, router],
  );

  useNewRequests(on, useApprovalAlerts(on), show);
  useNewRequests(on, useRequestAlerts(on), show);

  useEffect(() => {
    if (!on) {
      newest.current = null;
      return;
    }
    // Only a read made after the notifications came on sets the start, so items that
    // came in while they were off are not shown. The list is newest first.
    if (!latest || (newest.current == null && dataUpdatedAt < onSince.current)) return;
    const start = newest.current;
    const top = latest[0]?.createdAt ?? '';
    newest.current = start != null && start > top ? start : top;
    if (start == null) return;
    const fresh = latest.filter(
      (n) => n.createdAt > start && n.readAt == null && n.snoozedUntil == null,
    );
    show(
      fresh.map((n) => {
        const project = projects?.find((p) => p.id === n.projectId);
        const team = teams?.find((one) => one.id === n.documentTeamId);
        const ws = workspaces?.find((one) => one.id === n.workspaceId)?.slug;
        // A request to join has no page of its own: it is answered in the inbox.
        let path: string | null = null;
        if (ws && n.joinRequestId != null) path = `${homeInboxPath(ws)}?notification=${n.id}`;
        else if (ws) path = notificationPath(n, ws, { project: project?.ref, team: team?.ref });
        return {
          tag: `inbox-${n.id}`,
          title: notificationSubject(n, tDocuments('untitled')),
          body: notificationEventText(n, te),
          path,
        };
      }),
    );
  }, [on, latest, dataUpdatedAt, projects, teams, workspaces, show, te, tDocuments]);
}
