import type { ImapFlow, MessageStructureObject } from 'imapflow';
import { z } from 'zod';
import type { CustomToolEntry, ToolFile } from '../../types';
import {
  fetchMessage,
  folderInput,
  folderOf,
  formatAddresses,
  withImap,
  type MailNames,
} from './client';
import { messageSummary } from './search';

// The api holds an opened file to the instance's attachment size limit. This bound keeps
// a download from filling memory before that.
const MAX_ATTACHMENT_MB = 50;

export interface MessageParts {
  text?: string;
  html?: string;
  attachments: { id: string; filename: string; type: string; size?: number }[];
}

// The body is the first text/plain part that is not an attachment, else the first
// text/html one. Every other part is an attachment, an inline image too. A forwarded
// message is one attachment: its own parts are not the body of this one. A message
// that is not multipart has only part 1.
export function messageParts(
  node: MessageStructureObject | undefined,
  out: MessageParts = { attachments: [] },
): MessageParts {
  if (!node) return out;
  if (node.childNodes?.length && node.type !== 'message/rfc822') {
    for (const child of node.childNodes) messageParts(child, out);
    return out;
  }
  const filename = node.dispositionParameters?.filename ?? node.parameters?.name;
  const part = node.part ?? '1';
  const inline = !filename && node.disposition !== 'attachment';
  if (inline && node.type === 'text/plain') {
    out.text ??= part;
    return out;
  }
  if (inline && node.type === 'text/html') {
    out.html ??= part;
    return out;
  }
  out.attachments.push({
    id: part,
    filename: filename ?? (node.type === 'message/rfc822' ? 'message.eml' : 'unnamed'),
    type: node.type,
    size: node.size,
  });
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? match;
    const code =
      entity[1] === 'x' || entity[1] === 'X'
        ? parseInt(entity.slice(2), 16)
        : Number(entity.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

const BLOCKS = 'p, div, tr, li, h1, h2, h3, h4, h5, h6, table, blockquote';

// What a model needs from an HTML-only message: its text, line breaks and link targets.
// The built-in HTMLRewriter parses it, so no markup is stripped by hand. Its text chunks
// arrive as written, entities included, and are decoded once at the end.
export async function htmlToText(html: string): Promise<string> {
  let text = '';
  let hidden = 0;
  await new HTMLRewriter()
    .on('script, style, title', {
      element(element) {
        hidden++;
        element.onEndTag(() => {
          hidden--;
        });
      },
    })
    .on('br', {
      element() {
        text += '\n';
      },
    })
    .on(BLOCKS, {
      element(element) {
        element.onEndTag(() => {
          text += '\n';
        });
      },
    })
    .on('a[href]', {
      element(element) {
        const href = element.getAttribute('href') ?? '';
        const start = text.length;
        element.onEndTag(() => {
          const label = text.slice(start).trim();
          if (!label) text += href;
          else if (label !== href) text += ` (${href})`;
        });
      },
    })
    .onDocument({
      text(chunk) {
        if (!hidden) text += chunk.text;
      },
    })
    .transform(new Response(html))
    .arrayBuffer();
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// The part decoded from its transfer encoding. A text part also comes in UTF-8.
export async function downloadPart(
  client: ImapFlow,
  uid: number,
  part: string,
  maxBytes?: number,
): Promise<Buffer | undefined> {
  const { content } = await client.download(String(uid), part, { uid: true, maxBytes });
  if (!content) return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of content) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function messageInput(names: MailNames) {
  return {
    folder: folderInput(names),
    uid: z.number().int().positive().describe(`Message uid from ${names.prefix}_search.`),
  };
}

export const readTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_read`,
  group: 'Reading',
  label: `${names.label} Read`,
  description: `Read one message: its headers, its text and its attachments, each with the id ${names.prefix}_read_attachment opens. An HTML-only message is returned as text with link targets in brackets. Reading does not mark the message as read; use ${names.prefix}_mark for that.`,
  inputSchema: z.object(messageInput(names)),
  execute: (credential, input) => {
    const folder = folderOf(input);
    const uid = Number(input.uid);
    return withImap(credential, async (client) => {
      await client.mailboxOpen(folder, { readOnly: true });
      const message = await fetchMessage(client, folder, uid, {
        envelope: true,
        flags: true,
        bodyStructure: true,
      });
      const parts = messageParts(message.bodyStructure);
      let text = '';
      const body = parts.text ?? parts.html;
      if (body) {
        const raw = (await downloadPart(client, uid, body))?.toString('utf8') ?? '';
        text = parts.text ? raw : await htmlToText(raw);
      }
      return {
        ...messageSummary(message),
        cc: formatAddresses(message.envelope?.cc),
        replyTo: formatAddresses(message.envelope?.replyTo),
        text,
        attachments: parts.attachments,
      };
    });
  },
});

export const readAttachmentTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_read_attachment`,
  group: 'Reading',
  label: `${names.label} Read Attachment`,
  description:
    'Open one attachment of a message. An image comes back as the image; a PDF, text, .xlsx, .csv or .docx file as its content. Before every call, ask the user whether to open this attachment, naming the file, and call only after they agree. Without that consent, do not open it.',
  returnsFile: true,
  inputSchema: z.object({
    ...messageInput(names),
    attachment: z.string().min(1).describe(`The attachment id from ${names.prefix}_read.`),
  }),
  execute: (credential, input) => {
    const folder = folderOf(input);
    const uid = Number(input.uid);
    const id = String(input.attachment);
    return withImap(credential, async (client): Promise<ToolFile> => {
      await client.mailboxOpen(folder, { readOnly: true });
      const message = await fetchMessage(client, folder, uid, { bodyStructure: true });
      const attachment = messageParts(message.bodyStructure).attachments.find((a) => a.id === id);
      if (!attachment) {
        throw new Error(
          `Message ${uid} has no attachment ${id}. Take the id from ${names.prefix}_read.`,
        );
      }
      // imapflow cuts a download at maxBytes without an error, so one byte over the bound
      // tells a file that is too large from one that fits exactly.
      const limit = MAX_ATTACHMENT_MB * 1024 * 1024;
      const data = await downloadPart(client, uid, id, limit + 1);
      if (!data) throw new Error(`Could not download ${attachment.filename}.`);
      if (data.length > limit) {
        throw new Error(`${attachment.filename} is larger than ${MAX_ATTACHMENT_MB} MB.`);
      }
      return { filename: attachment.filename, contentType: attachment.type, data };
    });
  },
});
