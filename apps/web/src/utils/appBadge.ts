// The unread count useAppBadge puts on the app icon stays there after the page is gone.
export function clearAppBadge() {
  if (typeof navigator === 'undefined' || !('clearAppBadge' in navigator)) return;
  navigator.clearAppBadge().catch(() => {});
}
