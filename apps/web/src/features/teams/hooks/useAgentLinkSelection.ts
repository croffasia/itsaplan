import { useState } from 'react';

// Apply only the editor's toggles over fresh links. A toggle while saving can undo a
// change in the pending request even when it matches the links still in the cache.
export function useAgentLinkSelection(links: { id: number }[] | undefined, saving: boolean) {
  const [changes, setChanges] = useState(() => new Map<number, boolean>());
  const linked = new Set(links?.map((item) => item.id));
  const selected = new Set(linked);
  for (const [id, on] of changes) {
    if (on) selected.add(id);
    else selected.delete(id);
  }
  const ids = [...selected];
  const dirty = selected.size !== linked.size || ids.some((id) => !linked.has(id));

  function toggle(ids: number[], on: boolean) {
    setChanges((prev) => {
      const next = new Map(prev);
      for (const id of ids) {
        if (!saving && linked.has(id) === on) next.delete(id);
        else next.set(id, on);
      }
      return next;
    });
  }

  function saved() {
    setChanges((current) => new Map([...current].filter(([id, on]) => changes.get(id) !== on)));
  }

  return { linked, ids, dirty, touched: changes.size > 0, toggle, saved };
}
