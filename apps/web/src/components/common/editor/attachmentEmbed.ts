import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { type Editor } from '@tiptap/react';

// Embedding an attachment into a description. Both a stored Attachment and a
// fresh upload response satisfy this shape.
export type Embeddable = { url: string; contentType: string; filename: string };

export const isImage = (a: Embeddable) => a.contentType.startsWith('image/');
// Browsers report a TypeScript file as an MPEG transport stream, a video no
// browser plays.
export const isVideo = (a: Embeddable) =>
  a.contentType.startsWith('video/') && !a.filename.toLowerCase().endsWith('.ts');
// next/image's optimizer refuses SVG (dangerouslyAllowSVG is off), and an
// attachment URL (/media/.../raw) has no .svg extension for it to skip the
// optimizer by, so an SVG has to be shown unoptimized. Shown in an <img>, it
// runs no script.
export const isSvg = (a: Embeddable) => a.contentType.split(';')[0].trim() === 'image/svg+xml';

// The editor refuses a link to a blob: URL and would show its tag as text, so a file that waits
// for its issue is only listed among the attachments, unless it is an image or a video.
export const canEmbed = (a: Embeddable) => isImage(a) || isVideo(a) || !a.url.startsWith('blob:');

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

// HTML handed to the tiptap editor (drag from the Attachments panel, file drop
// on the editor): images become an inline <img>, videos an inline <video>,
// everything else a link. tiptap parses the HTML through its schema, so each
// lands as the matching node.
export function attachmentHtml(a: Embeddable): string {
  const url = escapeHtml(a.url);
  const filename = escapeHtml(a.filename);
  if (isImage(a)) return `<img src="${url}" alt="${filename}">`;
  if (isVideo(a)) return `<video src="${url}" controls></video>`;
  return `<a href="${url}">${filename}</a>`;
}

// Inserts `a` at `pos` and returns the position just after it. tiptap leaves an
// inserted image or video selected, so the next key typed would replace it: the caret
// goes to the text after it instead, on a new line when nothing follows.
export function insertEmbed(editor: Editor, pos: number, a: Embeddable): number {
  editor.chain().insertContentAt(pos, attachmentHtml(a)).focus().run();
  const end = editor.state.selection.to;
  const after = TextSelection.findFrom(editor.state.doc.resolve(end), 1, true);
  if (after) editor.view.dispatch(editor.state.tr.setSelection(after));
  else editor.commands.insertContentAt(end, { type: 'paragraph' });
  return end;
}

// Uploads each file and inserts it starting at `pos`, advancing past each insertion.
// A file that fails is skipped: its upload reports the failure.
export async function insertUploads(
  editor: Editor,
  files: FileList,
  pos: number,
  upload: (file: File) => Promise<Embeddable>,
) {
  const mapPosition = ({
    transaction,
    appendedTransactions,
  }: {
    transaction: Transaction;
    appendedTransactions: Transaction[];
  }) => {
    pos = transaction.mapping.map(pos);
    for (const appended of appendedTransactions) pos = appended.mapping.map(pos);
  };

  editor.on('transaction', mapPosition);
  try {
    for (const file of Array.from(files)) {
      if (editor.isDestroyed) break;
      const a = await upload(file).catch(() => null);
      if (!a || editor.isDestroyed || !canEmbed(a)) continue;
      pos = insertEmbed(editor, pos, a);
    }
  } finally {
    editor.off('transaction', mapPosition);
  }
}

// A card dragged into an editor carries the embed, which tiptap inserts as is.
export function setEmbedDragData(dataTransfer: DataTransfer, a: Embeddable) {
  dataTransfer.setData('text/html', attachmentHtml(a));
  dataTransfer.setData('text/plain', a.url);
  dataTransfer.effectAllowed = 'copy';
}

// The same embed as markdown, for appending to the description text directly.
// Markdown has no video syntax, so a video stays a raw <video> tag (the Video
// tiptap node parses it back).
export function attachmentMarkdown(a: Embeddable): string {
  if (isImage(a)) return `![${a.filename}](${a.url})`;
  if (isVideo(a)) return `<video src="${a.url}" controls></video>`;
  return `[${a.filename}](${a.url})`;
}

// Drops the embeds of `url` from markdown text: a markdown image or link, plus
// the raw <img>/<video> tags a sized image and a video serialize to. Used on a
// URL that never became an attachment, so no dead link is stored.
function stripEmbed(markdown: string, url: string): string {
  const quoted = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The editor quotes attributes. A ">" in a filename does not end the tag.
  const attrs = '(?:[^">]|"[^"]*")*';
  return markdown
    .replace(
      new RegExp(String.raw`!?\[(?:\\.|[^[\]\\])*\]\(${quoted}(?: "(?:\\.|[^"\\])*")?\)`, 'g'),
      '',
    )
    .replace(new RegExp(`<img\\b[^>]*src="${quoted}"${attrs}>`, 'g'), '')
    .replace(new RegExp(`<video[^>]*src="${quoted}"${attrs}>\\s*</video>`, 'g'), '');
}

// An issue must exist before files can be uploaded. Leave local embeds out of
// the create request, then restore only successful uploads from the original draft.
export function resolvePendingEmbeds(
  markdown: string,
  localUrls: readonly string[],
  storedUrls?: ReadonlyMap<string, string>,
): string {
  for (const local of localUrls) {
    const stored = storedUrls?.get(local);
    markdown = stored ? markdown.replaceAll(local, stored) : stripEmbed(markdown, local);
  }
  return markdown;
}

// Points the embeds of `from` at `to` on a live editor. Used when a pending file
// is swapped for an annotated copy, which lives at a new blob: URL. Only nodes
// with a src are rewritten — an annotated file is an image, never a link.
export function replaceEmbed(editor: Editor, from: string, to: string) {
  if (editor.isDestroyed) return;
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    if (node.attrs.src !== from) return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: to });
    return false;
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

// The same removal on a live editor: the image or video node whose src `matches`, and
// a link whose href does.
export function removeEmbed(editor: Editor, matches: (url: string) => boolean) {
  if (editor.isDestroyed) return;
  const embeds = (url: unknown) => typeof url === 'string' && matches(url);
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    if (!embeds(node.attrs.src) && !node.marks.some((m) => embeds(m.attrs.href))) return;
    tr.delete(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize));
    return false;
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}
