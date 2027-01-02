// The Clipboard API exists only on a secure origin, and a self-hosted instance may be
// served over plain http, so a hidden textarea is the fallback.
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // A modal dialog or menu pulls focus back inside itself and drops the selection, so
    // the textarea goes inside the one that holds focus.
    const focused = window.document.activeElement as HTMLElement | null;
    const host =
      focused?.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') ??
      window.document.body;
    const input = window.document.createElement('textarea');
    input.value = value;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    try {
      host.append(input);
      input.select();
      return window.document.execCommand('copy');
    } catch {
      return false;
    } finally {
      input.remove();
      focused?.focus();
    }
  }
}
