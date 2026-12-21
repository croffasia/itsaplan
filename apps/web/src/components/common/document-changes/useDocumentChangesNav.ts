import { useState, type RefObject } from 'react';

const CHANGED = [
  '.md-content > [data-diff]',
  '.md-content > .tableWrapper:has(> [data-diff])',
  '.md-content > a > img[data-diff]',
].join(', ');

// Steps through the changed blocks of a comparison drawn in `root`, in reading order: the block
// stopped at is brought into view and outlined.
export function useDocumentChangesNav(root: RefObject<HTMLElement | null>) {
  const [index, setIndex] = useState(-1);
  const go = (step: 1 | -1) => {
    const blocks = [...(root.current?.querySelectorAll<HTMLElement>(CHANGED) ?? [])];
    if (blocks.length === 0) return;
    const start = index < 0 && step === -1 ? 0 : index;
    const next = (start + step + blocks.length) % blocks.length;
    for (const block of blocks) block.removeAttribute('data-diff-current');
    blocks[next]!.setAttribute('data-diff-current', '');
    blocks[next]!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setIndex(next);
  };
  return { index, next: () => go(1), previous: () => go(-1) };
}
