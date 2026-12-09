import { useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import EditorLinkPreview from '@/components/common/editor/EditorLinkPreview';
import { internalLinkClick } from '@/components/common/editor/internalLinkClick';
import { openLinkOnModifierClick } from '@/components/common/editor/modifierClickLink';
import { createLinkKeyboardHandlers } from '@/components/common/editor/linkKeyboardHandlers';
import { stickerEditorExtensions } from '../utils/stickerEditorExtensions';

export default function StickerEditor({
  value,
  onChange,
  onReady,
  editable,
}: {
  value: string;
  onChange: (markdown: string) => void;
  onReady?: (editor: Editor | null) => void;
  editable: boolean;
}) {
  const t = useTranslations('notes');
  const router = useRouter();
  const openInAppRef = useRef(router.push);
  openInAppRef.current = (href: string) => router.push(href);
  const linkKeyboardHandlers = useMemo(
    () => createLinkKeyboardHandlers(false, (href) => openInAppRef.current(href)),
    [],
  );
  const editor = useEditor({
    immediatelyRender: false,
    editable,
    extensions: stickerEditorExtensions(t('notePlaceholder')),
    content: value,
    editorProps: {
      attributes: { class: 'md-content nopan focus:outline-none' },
      handleClick(view, _pos, event) {
        // The click that follows opens it in place (linkKeyboardHandlers).
        if (internalLinkClick(event, view.dom)) return true;
        return openLinkOnModifierClick(event, view);
      },
      handleDOMEvents: linkKeyboardHandlers,
    },
    onUpdate: ({ editor }) => onChange(editor.storage.markdown.getMarkdown()),
  });

  useEffect(() => {
    onReady?.(editor);
  }, [editor, onReady]);

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

  if (!editor) return null;
  return (
    <>
      <EditorContent editor={editor} />
      <EditorLinkPreview editor={editor} compact={false} />
    </>
  );
}
