import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

// Asks before leaving the page while `dirty`: closing or reloading the tab, and following a
// link inside the app, which the App Router handles without a page unload. The browser's
// Back button is not covered: the App Router owns history.state, and an entry pushed
// outside it makes Next reload the page.
export function useUnsavedChangesWarning(dirty: boolean): void {
  const t = useTranslations('zuna.workflows');
  const message = t('leaveConfirm');

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Capture phase: runs before Next's Link handler, which navigates on the same click.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank') return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname)
        return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, message]);
}
