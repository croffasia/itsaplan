import { useCallback, useEffect, useMemo, useRef } from 'react';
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
// covers one board. `flush` saves what waits at once.
export function useCanvasAutosave(
  projectKey: string,
  boardId: number,
  nodes: StickerNodeType[],
  edges: Edge[],
  enabled: boolean,
): { status: SaveStatus; flush: () => void } {
  const save = useSaveNoteCanvas(projectKey, boardId);
  const saveRef = useRef(save);
  saveRef.current = save;

  const serialized = useMemo(() => JSON.stringify(toCanvas(nodes, edges)), [nodes, edges]);

  // A revert must follow an in-flight write even if it restores the initially loaded canvas.
  const submitted = useRef(serialized);
  const latest = useRef({ serialized, enabled });
  latest.current = { serialized, enabled };

  const flush = useCallback(() => {
    const { serialized, enabled } = latest.current;
    if (!enabled || (serialized === submitted.current && !saveRef.current.isError)) return;
    submitted.current = serialized;
    saveRef.current.mutate(JSON.parse(serialized));
  }, []);

  useEffect(() => {
    if (!enabled || (serialized === submitted.current && !saveRef.current.isError)) return;
    const timer = setTimeout(flush, AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [serialized, enabled, flush]);

  useEffect(() => flush, [flush]);

  let status: SaveStatus = save.isError ? 'error' : 'saved';
  if (serialized !== submitted.current) status = 'unsaved';
  else if (save.isPending) status = 'saving';
  return { status, flush };
}
