import { useContext, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { PenLine } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { cn } from '@/lib/utils';
import { useMediaVersions } from '@/context/mediaVersions';
import { ImageActionsContext } from './imageActionsContext';
import { imageStyleObject } from './imageStyle';

// Below this an image is too small to grab again.
const MIN_WIDTH = 60;

// Only the width is stored — .md-content img keeps height:auto.
export default function EditorResizableImage({
  node,
  updateAttributes,
  editor,
  selected,
}: NodeViewProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const { versioned } = useMediaVersions();
  const t = useTranslations('common');
  const actions = useContext(ImageActionsContext)?.(node.attrs.src as string);
  // Set while dragging: no transaction (and no undo step) per pointermove.
  const [dragWidth, setDragWidth] = useState<number | null>(null);

  const width = dragWidth ?? (node.attrs.width as number | null);

  function startResize(event: ReactPointerEvent) {
    const img = imgRef.current;
    if (!img) return;
    // Otherwise the pointerdown selects the node and starts a native drag.
    event.preventDefault();

    const startX = event.clientX;
    const startWidth = img.getBoundingClientRect().width;
    // Wider than the editor is not reachable on screen, so do not store it.
    const maxWidth = editor.view.dom.clientWidth;
    const widthAt = (clientX: number) =>
      Math.round(Math.min(maxWidth, Math.max(MIN_WIDTH, startWidth + clientX - startX)));

    const onMove = (move: globalThis.PointerEvent) => setDragWidth(widthAt(move.clientX));
    const onUp = (up: globalThis.PointerEvent) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      setDragWidth(null);
      updateAttributes({ width: widthAt(up.clientX) });
      // The width saves on blur, and a drag alone leaves the editor unfocused.
      editor.commands.focus();
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  }

  return (
    <NodeViewWrapper className="group relative inline-block max-w-full leading-none">
      {/* next/image needs intrinsic dimensions, which markdown does not carry. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={versioned(node.attrs.src as string)}
        alt={(node.attrs.alt as string | null) ?? ''}
        title={(node.attrs.title as string | null) ?? undefined}
        // The dragged width wins over the embed's own sizing.
        style={{
          ...imageStyleObject(node.attrs.style as string | null),
          ...(width ? { width } : {}),
        }}
        // A node view has no drag handle of its own; without one the image is stuck.
        data-drag-handle
        // Read by MarkdownEditor's mousedown and by the zoom cursor in globals.css.
        data-viewable={actions ? '' : undefined}
        // While the editor is focused a click selects the image instead.
        onClick={() => {
          if (!editor.isFocused) actions?.view();
        }}
      />
      {actions?.edit && (
        <button
          type="button"
          onClick={actions.edit}
          aria-label={t('edit')}
          title={t('edit')}
          className={cn(
            'absolute end-1 top-1 flex size-6 items-center justify-center rounded-md bg-background/85 text-muted-foreground opacity-0 shadow-xs transition-opacity group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
            // A selection outlives a blur, so only a focused editor's selection counts.
            selected && 'in-[.ProseMirror-focused]:opacity-100',
          )}
        >
          <PenLine className="size-3.5" />
        </button>
      )}
      {/* Only on the image a click has selected, while its editor has the focus. */}
      {editor.isEditable && selected && (
        <span
          role="presentation"
          onPointerDown={startResize}
          className="absolute right-1 bottom-1 hidden size-3 cursor-nwse-resize rounded-sm border border-background bg-primary in-[.ProseMirror-focused]:block"
        />
      )}
    </NodeViewWrapper>
  );
}
