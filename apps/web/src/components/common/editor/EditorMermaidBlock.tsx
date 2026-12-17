import { useState } from 'react';
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useMermaidDiagram } from './useMermaidDiagram';

type View = 'code' | 'diagram';

const VIEWS: View[] = ['code', 'diagram'];

// A ```mermaid code block drawn as its diagram. While the text is editable a switch shows the
// code, with the diagram under it redrawn as it is typed. Read-only, only the diagram shows:
// globals.css hides the `data-diagram-edit` parts from the editor's own contenteditable
// attribute, because a block is not redrawn when the page turns editable.
export default function EditorMermaidBlock({
  node,
  editor,
  getPos,
  selected,
  selectionInside = false,
}: ReactNodeViewProps) {
  const t = useTranslations('common.editor');
  const source = node.textContent;
  const { svg, error } = useMermaidDiagram(source);
  // A new block opens on its code: there is nothing to draw yet.
  const [view, setView] = useState<View>(source.trim() ? 'diagram' : 'code');
  const [seen, setSeen] = useState({ selectionInside, source });
  if (seen.selectionInside !== selectionInside || seen.source !== source) {
    setSeen({ selectionInside, source });
    // The cursor moved into the code or typed in it, so the code has to be on screen. A click on
    // the diagram selects the whole block and puts no cursor there.
    if (selectionInside && editor.isEditable) setView('code');
  }
  // A diagram that drew, or the first one still drawing: its code does not flash in before it.
  const diagramShown = svg !== null || (error === null && source.trim() !== '');
  const codeShown = view === 'code' || !diagramShown;

  return (
    <NodeViewWrapper dir="ltr" className="flex flex-col gap-2">
      <div
        contentEditable={false}
        data-diagram-edit=""
        className="flex items-center justify-between gap-2 select-none"
      >
        <span className="font-mono text-xs text-muted-foreground">mermaid</span>
        <div className="flex gap-0.5">
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={cn(
                'inline-flex h-6 items-center rounded-md px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                view === option
                  ? 'bg-secondary text-secondary-foreground'
                  : 'text-muted-foreground hover:bg-accent/50',
              )}
            >
              {option === 'code' ? t('diagramCode') : t('diagramView')}
            </button>
          ))}
        </div>
      </div>
      <NodeViewContent<'pre'>
        as="pre"
        data-diagram-edit={diagramShown ? '' : undefined}
        className={cn(!codeShown && 'hidden')}
        style={{ whiteSpace: 'pre' }}
      />
      {svg && (
        <div
          contentEditable={false}
          onMouseDown={(event) => {
            const pos = getPos();
            if (!editor.isEditable || event.button !== 0 || pos === undefined) return;
            event.preventDefault();
            editor.chain().setNodeSelection(pos).focus(null, { scrollIntoView: false }).run();
          }}
          className={cn(
            'flex items-start justify-center overflow-x-auto rounded-md',
            // A selection outlives a blur, so only a focused editor's selection counts.
            selected && 'in-[.ProseMirror-focused]:ring-2 in-[.ProseMirror-focused]:ring-ring/50',
          )}
          // Mermaid's strict security level sanitizes the SVG it returns.
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      {error && (
        <div contentEditable={false} className="text-xs">
          <p className="font-medium text-destructive">{t('diagramError')}</p>
          <p className="mt-1 font-mono break-words whitespace-pre-wrap text-muted-foreground">
            {error}
          </p>
        </div>
      )}
    </NodeViewWrapper>
  );
}
