import type { DiffNode } from '@repo/editor';

export type DocumentChangesSegment = { folded: boolean; blocks: DiffNode[] };

// Unchanged blocks shown on each side of a change.
const CONTEXT = 1;

// The blocks of a comparison in reading order, a run of unchanged blocks folded past the
// context around the changes next to it. Without a change every block is shown.
export function documentChangesSegments(blocks: DiffNode[]): DocumentChangesSegment[] {
  if (!blocks.some((block) => block.attrs?.diff)) return [{ folded: false, blocks }];
  const out: DocumentChangesSegment[] = [];
  const show = (part: DiffNode[]) => {
    if (part.length === 0) return;
    const last = out[out.length - 1];
    if (last && !last.folded) last.blocks.push(...part);
    else out.push({ folded: false, blocks: [...part] });
  };
  let start = 0;
  while (start < blocks.length) {
    const changed = Boolean(blocks[start]!.attrs?.diff);
    let end = start;
    while (end < blocks.length && Boolean(blocks[end]!.attrs?.diff) === changed) end++;
    const run = blocks.slice(start, end);
    const before = start > 0 ? CONTEXT : 0;
    const after = end < blocks.length ? CONTEXT : 0;
    if (changed || run.length <= before + after + 1) show(run);
    else {
      show(run.slice(0, before));
      out.push({ folded: true, blocks: run.slice(before, run.length - after) });
      show(run.slice(run.length - after));
    }
    start = end;
  }
  return out;
}
