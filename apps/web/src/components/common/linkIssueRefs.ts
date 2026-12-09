import { issuePath, splitProjectRef } from '@/utils/paths';
import { splitIssueRefs } from './editor/issueRef';

// Turns every KEY-123 of the given projects in rendered markdown into a link to the issue,
// opened in a new tab as the other links of Markdown are. Text in a link or in code stays
// as written.
export function linkIssueRefs(nodes: ChildNode[], refs: readonly string[]) {
  const refByKey = new Map(refs.map((ref) => [splitProjectRef(ref).key, ref]));
  if (refByKey.size === 0) return;
  const keys = [...refByKey.keys()];
  for (const node of nodes) {
    if (node.nodeType !== 1) continue;
    const doc = node.ownerDocument!;
    const walker = doc.createTreeWalker(node, 4);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      if (text.parentElement?.closest('a, code, pre')) continue;
      const parts = splitIssueRefs(text.data, keys);
      if (parts.length === 1) continue;
      text.replaceWith(
        ...parts.map((part) => {
          if (part.kind === 'text') return part.text;
          const link = doc.createElement('a');
          link.href = issuePath(refByKey.get(part.key)!, part.sequence);
          link.textContent = `${part.key}-${part.sequence}`;
          link.target = '_blank';
          link.rel = 'noreferrer';
          return link;
        }),
      );
    }
  }
}
