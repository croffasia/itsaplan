import { useEffect, useMemo, useRef } from 'react';
import type { Edge } from '@xyflow/react';
import { useSaveNoteCanvas } from '../services/noteBoards.service';
import type { StickerNodeType } from '../components/StickerNode';
import { toCanvas } from '../utils/noteCanvas';

// 'unsaved' — edits made, not yet persisted (waiting out the debounce);
// 'saving' — the save request is in flight; 'saved'/'error' — its result.
export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error';

// Milliseconds between the last edit and the save request.
const AUTOSAVE_DELAY = 2000;

// Persist the board a while after the last change, reporting the save state so the
// UI can show it. Opening a board does not save it (the initial canvas matches the
// saved snapshot). The host keys the canvas by board id, so one hook instance
// covers one board.
export function useCanvasAutosave(
  projectKey: string,
  boardId: number,
  nodes: StickerNodeType[],
  edges: Edge[],
  enabled: boolean,
): SaveStatus {
  const save = useSaveNoteCanvas(projectKey, boardId);
  const saveRef = useRef(save);
  saveRef.current = save;

  const serialized = useMemo(() => JSON.stringify(toCanvas(nodes, edges)), [nodes, edges]);

  // A revert must follow an in-flight write even if it restores the initially loaded canvas.
  const submitted = useRef(serialized);
  const latest = useRef({ serialized, enabled });
  latest.current = { serialized, enabled };

  useEffect(() => {
    if (!enabled || (serialized === submitted.current && !saveRef.current.isError)) return;
    const timer = setTimeout(() => {
      submitted.current = serialized;
      saveRef.current.mutate(JSON.parse(serialized));
    }, AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [serialized, enabled]);

  useEffect(() => {
    return () => {
      const { serialized, enabled } = latest.current;
      if (enabled && (serialized !== submitted.current || saveRef.current.isError)) {
        submitted.current = serialized;
        saveRef.current.mutate(JSON.parse(serialized));
      }
    };
  }, []);

  if (serialized !== submitted.current) return 'unsaved';
  if (save.isPending) return 'saving';
  return save.isError ? 'error' : 'saved';
}
