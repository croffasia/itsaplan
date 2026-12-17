import type { DocumentSpace } from './space';

// A block that an extension of the instance puts on a page keeps only the extension's kind and the
// block's ref there (`DocumentBlock` of @repo/editor). Where a page is read outside the editor (the
// API and MCP, the export, a shared link), the block's text comes from the extension: Markdown, and
// editor JSON for a shared link. The reader names the page's space; `userId` is null for the reader
// of a shared link. A block the answer leaves out reads as empty.
export type DocumentBlockText = { markdown: string; json: Record<string, unknown>[] };
export type DocumentBlockReader = DocumentSpace & {
  documentId: number;
  userId: string | null;
};
export type DocumentBlockSource = (
  blocks: { kind: string; ref: string }[],
  reader: DocumentBlockReader,
) => Promise<Map<string, DocumentBlockText>>;

const noBlocks: DocumentBlockSource = async () => new Map();
let source = noBlocks;

export function setDocumentBlockSource(next: DocumentBlockSource = noBlocks): void {
  source = next;
}

// The key of a block in the source's answer.
export const documentBlockKey = (kind: string, ref: string) => `${kind}:${ref}`;

export function readDocumentBlocks(
  blocks: { kind: string; ref: string }[],
  reader: DocumentBlockReader,
): Promise<Map<string, DocumentBlockText>> {
  return source(blocks, reader);
}
