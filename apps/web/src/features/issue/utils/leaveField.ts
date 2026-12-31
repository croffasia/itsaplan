import type { TiptapEditorHTMLElement } from '@tiptap/core';

// Escape in a text field of a dialog. The dialog has marked the key as handled, and the editor
// skips such a key, so its own Escape runs here: it closes an open "@" or "/" list, else the
// box it is in, else leaves the field.
export function leaveField(field: HTMLElement, event: KeyboardEvent) {
  const { editor } = field as TiptapEditorHTMLElement;
  if (editor) editor.view.someProp('handleKeyDown', (handle) => handle(editor.view, event));
  else field.blur();
}
