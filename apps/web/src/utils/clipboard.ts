// The Clipboard API exists only on a secure origin, and a self-hosted instance may be
// served over plain http, so the copy command is the fallback. An open menu or dialog takes
// the focus back from the textarea, and the command then copies what is selected there, so
// the copy event gets the text itself.
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const input = window.document.createElement('textarea');
    input.value = value;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    // A popover closes when it sees the focus land outside it.
    input.addEventListener('focusin', (event) => event.stopPropagation());
    let filled = false;
    const fill = (event: ClipboardEvent) => {
      if (!event.clipboardData) return;
      event.clipboardData.setData('text/plain', value);
      event.preventDefault();
      event.stopImmediatePropagation();
      filled = true;
    };
    window.addEventListener('copy', fill, true);
    try {
      window.document.body.append(input);
      input.select();
      return window.document.execCommand('copy') && filled;
    } catch {
      return false;
    } finally {
      window.removeEventListener('copy', fill, true);
      input.remove();
    }
  }
}
