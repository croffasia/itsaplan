// Moves a block that markdown-it left inside a paragraph (a raw <img> or <table>) out
// of it, splitting the paragraph around it.
export function extractElement(node: Element) {
  const parent = node.parentElement!;
  const prepend = parent.cloneNode() as Element;
  while (parent.firstChild && parent.firstChild !== node) prepend.appendChild(parent.firstChild);
  if (prepend.childNodes.length > 0) parent.parentElement!.insertBefore(prepend, parent);
  parent.parentElement!.insertBefore(node, parent);
  if (parent.childNodes.length === 0) parent.remove();
}
