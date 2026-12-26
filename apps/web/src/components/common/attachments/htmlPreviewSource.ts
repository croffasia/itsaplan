import { decodeText } from '@/lib/textEncoding';
import { isHtmlAttachment } from '@/utils/uploadLimits';

const filePath =
  /^\/(?:media\/initiative-attachments|protected-media\/documents\/[1-9]\d*\/assets)\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/raw$/i;
const maxBytes = 10 * 1024 * 1024;
const policy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'";

export function isPreviewPath(url: string) {
  return filePath.test(url);
}

export async function htmlPreviewSource(url: string, filename: string, signal: AbortSignal) {
  if (!isPreviewPath(url)) throw new Error('Invalid HTML attachment path');
  const response = await fetch(url, { signal, redirect: 'error', mode: 'same-origin' });
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !response.body || !isHtmlAttachment({ contentType, filename })) {
    throw new Error('Expected an HTML attachment');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return { error: 'tooLarge' } as const;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const html = await decodeText(bytes);
  if (!html.trim()) return { error: 'empty' } as const;
  // Apply the policy before parsing any markup from the attachment.
  return {
    source: `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${html}`,
  };
}
