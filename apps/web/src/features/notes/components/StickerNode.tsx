'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { type Editor } from '@tiptap/react';
import { GripHorizontal } from 'lucide-react';
import {
  Handle,
  Position,
  NodeResizer,
  useReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import type { NoteSticker } from '@/lib/api/endpoints/noteBoards';
import { useShell } from '@/context/shellContext';
import { stickerTint } from '../utils/stickerColors';
import { stickerToIssue } from '../utils/stickerToIssue';
import StickerEditor from './StickerEditor';
import { useNoteBoardAccess } from '../hooks/useNoteBoardAccess';
import StickerToolbar from './StickerToolbar';

export type StickerNodeType = Node<NoteSticker, 'sticker'>;

// One sticky note on the canvas. Edits are written straight back into the React
// Flow node; the canvas persists the whole board. Without note_boards edit, or in an
// archived project, the card is read-only.
export default function StickerNode({ id, data, selected }: NodeProps<StickerNodeType>) {
  const { setNodes, setEdges } = useReactFlow();
  const { onAddIssue } = useShell();
  const { canEdit, canCreateIssue } = useNoteBoardAccess(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const t = useTranslations('notes');

  const update = (patch: Partial<NoteSticker>) => {
    setNodes((nodes) =>
      nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
    );
  };

  // The note itself stays on the board after the issue is created.
  const convert = () => onAddIssue(stickerToIssue(data));

  const remove = () => {
    setNodes((nodes) => nodes.filter((n) => n.id !== id));
    setEdges((edges) => edges.filter((e) => e.source !== id && e.target !== id));
  };

  return (
    <div
      className="sticker-note sticker-tint flex h-full w-full cursor-default flex-col rounded-xl border border-foreground/10 p-3 text-foreground shadow-lg"
      style={stickerTint(data.color)}
    >
      <NodeResizer isVisible={selected && canEdit} minWidth={200} minHeight={160} />
      <Handle type="target" position={Position.Left} className="!size-2 !bg-muted-foreground" />
      <Handle type="source" position={Position.Right} className="!size-2 !bg-muted-foreground" />

      <div className="mb-1 flex items-center gap-2">
        <input
          // `auto` once there is something to read, so a title keeps the script it
          // was typed in. An empty one has nothing to read from and would fall back
          // to left-to-right, taking the placeholder with it.
          dir={data.title ? 'auto' : undefined}
          value={data.title}
          onChange={(e) => update({ title: e.target.value })}
          readOnly={!canEdit}
          placeholder={t('noteTitlePlaceholder')}
          className="nodrag min-w-0 flex-1 cursor-text bg-transparent text-base font-semibold outline-none placeholder:text-muted-foreground"
        />
        {canEdit && (
          <span
            className="sticker-drag cursor-grab text-subtle-foreground hover:text-foreground active:cursor-grabbing"
            title={t('dragNote')}
          >
            <GripHorizontal className="size-4" />
          </span>
        )}
      </div>

      <div className="nodrag nowheel flex-1 cursor-text overflow-y-auto text-sm">
        <StickerEditor
          value={data.body}
          onChange={(md) => update({ body: md })}
          onReady={setEditor}
          editable={canEdit}
        />
      </div>

      <div className="sticker-drag mt-2 cursor-grab border-t border-foreground/10 pt-2 active:cursor-grabbing">
        <StickerToolbar
          editor={editor}
          color={data.color}
          onColorChange={(key) => update({ color: key })}
          onConvert={canCreateIssue ? convert : undefined}
          onDelete={remove}
          canEdit={canEdit}
        />
      </div>
    </div>
  );
}
