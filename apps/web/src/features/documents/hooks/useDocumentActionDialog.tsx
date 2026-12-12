'use client';

import { type ReactNode, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { DocumentAction } from '@/utils/documentExtensions';

type Opened = { action: DocumentAction; editor: Editor | null };

// Runs an edition's action: at once, or by opening its dialog, which `dialog` renders until the
// dialog closes. A menu that closes as the dialog takes focus renders `dialog` outside itself.
export function useDocumentActionDialog(): {
  run: (action: DocumentAction, editor: Editor | null) => void;
  dialog: ReactNode;
} {
  const [opened, setOpened] = useState<Opened | null>(null);
  const run = (action: DocumentAction, editor: Editor | null) => {
    if (action.Dialog) setOpened({ action, editor });
    else action.run?.(editor);
  };
  const Dialog = opened?.action.Dialog;
  return {
    run,
    dialog:
      opened && Dialog ? <Dialog editor={opened.editor} onClose={() => setOpened(null)} /> : null,
  };
}
