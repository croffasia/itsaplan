// Moves the blocks that markdown-it left inside a paragraph (a raw <img> or <table>) out of it,
// splitting the paragraph around them. Each paragraph is rebuilt once, so a paragraph with
// thousands of blocks takes time linear in their number.
export function extractElements(elements: Iterable<Element>) {
  const byParagraph = new Map<Element, Set<Node>>();
  for (const element of elements) {
    const paragraph = element.parentElement;
    if (!paragraph?.matches('p')) continue;
    const blocks = byParagraph.get(paragraph);
    if (blocks) blocks.add(element);
    else byParagraph.set(paragraph, new Set([element]));
  }
  for (const [paragraph, blocks] of byParagraph) {
    const parts = paragraph.ownerDocument.createDocumentFragment();
    let text: Element | null = null;
    while (paragraph.firstChild) {
      const child = paragraph.firstChild;
      if (blocks.has(child)) {
        parts.append(child);
        text = null;
        continue;
      }
      if (!text) {
        text = paragraph.cloneNode() as Element;
        parts.append(text);
      }
      text.append(child);
    }
    paragraph.replaceWith(parts);
  }
}
