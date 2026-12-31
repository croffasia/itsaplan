import { db, type projectDocument, type projectDocumentRevision } from '@repo/db';
import { markdownToDocumentJson } from '@repo/editor/markdown';
import { and, eq, isNull } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { storable } from '#shared/lib';
import { MAX_DOCUMENT_JSON_BYTES } from './service';

// The hashes of the texts found too large to convert, so that each is tried once.
const tooLarge = new Set<string>();
// The last texts converted, as many as fit in the JSON of one save, and always the last one.
// Readers that read a page before its first reader stored the JSON, and a version restored or
// copied without it, take the result instead of converting again.
const converted = new Map<string, { json: Record<string, unknown>; bytes: number }>();
let convertedBytes = 0;

// The editor JSON of a text stored as Markdown alone, or null for one too large to convert. The
// JSON may be larger than a save may be.
export function convertedJson(content: string): Record<string, unknown> | null {
  const hash = createHash('sha256').update(content).digest('base64');
  if (tooLarge.has(hash)) return null;
  const known = converted.get(hash);
  if (known) return known.json;
  const json = storable(markdownToDocumentJson(content));
  if (!json) {
    tooLarge.add(hash);
    return null;
  }
  const bytes = Buffer.byteLength(JSON.stringify(json));
  converted.set(hash, { json, bytes });
  convertedBytes += bytes;
  for (const [key, entry] of converted) {
    if (convertedBytes <= MAX_DOCUMENT_JSON_BYTES || key === hash) break;
    converted.delete(key);
    convertedBytes -= entry.bytes;
  }
  return json;
}

// The editor JSON of a page or of one of its versions. One stored as Markdown alone is converted
// by its first reader and keeps the result. An editing session exists only on a page that has
// JSON, so this write ends none.
export async function storedDocumentJson(
  table: typeof projectDocument | typeof projectDocumentRevision,
  row: {
    id: number;
    version: number;
    content: string;
    contentJson: Record<string, unknown> | null;
  },
): Promise<Record<string, unknown>> {
  if (row.contentJson) return row.contentJson;
  const contentJson = convertedJson(row.content);
  // Not stored: the editor would open this code block and save the page as code.
  if (!contentJson) {
    return {
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { blockId: null, language: null },
          content: [{ type: 'text', text: row.content }],
        },
      ],
    };
  }
  await db
    .update(table)
    .set({ contentJson })
    .where(and(eq(table.id, row.id), eq(table.version, row.version), isNull(table.contentJson)));
  return contentJson;
}
