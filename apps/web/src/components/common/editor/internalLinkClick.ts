// Files are served on the web origin too, and open in their own tab or download.
const FILE_PATH = /^\/(?:media|protected-media)\//;

// The in-app address of a plain left click on a link to a page of this app, or null for any
// other click, which the browser or the link extension handles as before.
export function internalLinkClick(event: MouseEvent, root: HTMLElement): string | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return null;
  if (!(event.target instanceof Element)) return null;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || !root.contains(link) || link.hasAttribute('download')) return null;
  if (window.getSelection()?.isCollapsed === false) return null;
  let url: URL;
  try {
    url = new URL(link.href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin || FILE_PATH.test(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
