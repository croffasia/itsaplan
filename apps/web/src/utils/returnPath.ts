// The last page of the app shell this tab showed. The account pages and Manage workspace are
// outside the shell, so their back link opens it again, whichever of their sections the user
// opened in between.
const KEY = 'shell-return-path';

export function rememberReturnPath(path: string): void {
  try {
    window.sessionStorage.setItem(KEY, path);
  } catch {
    // Storage unavailable (private mode): the back link opens the start page.
  }
}

export function returnPath(): string {
  try {
    const path = window.sessionStorage.getItem(KEY);
    // `//host` and `/\host` open another site.
    if (path && /^\/(?![/\\])/.test(path)) return path;
  } catch {
    // Storage unavailable (private mode): fall through to the start page.
  }
  return '/';
}
