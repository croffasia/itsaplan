import { toast } from 'sonner';
import { copyText } from '@/utils/clipboard';

// Safari accepts a clipboard write only within the click that asked for it, so text that
// is still being built is written as a pending item the clipboard waits for.
export async function writeClipboardText(text: string | Promise<string>): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
  } catch {
    if (!(await copyText(await text))) throw new Error('The copy was refused');
  }
}

export async function copyAndTell(
  text: string | Promise<string>,
  done: string,
  failed: string,
): Promise<void> {
  try {
    await writeClipboardText(text);
    toast.success(done);
  } catch {
    toast.error(failed);
  }
}

export async function copyIssueLinkWithTitle(url: string, label: string): Promise<boolean> {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.textContent = label;
  const escaped = label.replace(/[\\[\]*_`<>~&]/g, '\\$&').replace(/[\r\n]+/g, ' ');
  const markdown = `[${escaped}](${url})`;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([anchor.outerHTML], { type: 'text/html' }),
        'text/plain': new Blob([markdown], { type: 'text/plain' }),
      }),
    ]);
    return true;
  } catch {
    return copyText(markdown);
  }
}
