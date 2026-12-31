import type { ImapFlow, MailboxObject } from 'imapflow';
import type { ToolConfig } from '../../types';
import { formatAddresses, withImap } from './client';
import { downloadPart, htmlToText, messageParts } from './read';

// Email integrations whose credentials sign in over IMAP and can back an email trigger.
export const EMAIL_INTEGRATION_KEYS = ['email', 'outlook'] as const;

export function isEmailIntegrationKey(key: string): boolean {
  return (EMAIL_INTEGRATION_KEYS as readonly string[]).includes(key);
}

export interface MailboxCursor {
  uidValidity: string;
  lastUid: number;
}

export interface IncomingEmailAttachment {
  id: string;
  filename: string;
  type: string;
  size?: number;
}

export interface IncomingEmailMessage {
  folder: string;
  uid: number;
  uidValidity: string;
  messageId: string | null;
  date: string | null;
  from: string | null;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  truncated: boolean;
  attachments: IncomingEmailAttachment[];
}

export interface PollInboxOptions {
  folder?: string;
  limit?: number;
  maxBodyBytes?: number;
  maxBodyChars?: number;
  timeoutMs?: number;
}

export interface PollInboxResult {
  cursor: MailboxCursor;
  messages: IncomingEmailMessage[];
  hasMore: boolean;
}

const DEFAULT_FOLDER = 'INBOX';
const DEFAULT_LIMIT = 20;
const DEFAULT_MAX_BODY_BYTES = 64 * 1024;
const DEFAULT_MAX_BODY_CHARS = 16_000;

function isoDate(value: Date | string | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// Current highest UID in the open mailbox. UIDNEXT is strictly greater than every existing
// UID per RFC 3501, so uidNext - 1 baselines the mailbox without listing its messages.
async function currentTipUid(client: ImapFlow, box: MailboxObject): Promise<number> {
  if (typeof box.uidNext === 'number' && box.uidNext > 0) return box.uidNext - 1;
  if (box.exists === 0) return 0;
  const uids = await client.search({ all: true }, { uid: true });
  // A tip of 0 would take every message of the mailbox for a new one.
  if (!uids || uids.length === 0) throw new Error('The mail server listed no messages.');
  return uids.reduce((max, uid) => (uid > max ? uid : max), 0);
}

// Opens the mailbox read-only and returns any messages arriving after `cursor`.
// With no cursor, or after a UIDVALIDITY change, records the current tip without returning
// existing mail so already-present messages do not trigger runs.
export async function pollInbox(
  credential: ToolConfig,
  cursor: MailboxCursor | null,
  options: PollInboxOptions = {},
): Promise<PollInboxResult> {
  const folder = options.folder ?? DEFAULT_FOLDER;
  const limit = options.limit ?? DEFAULT_LIMIT;
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const maxBodyChars = options.maxBodyChars ?? DEFAULT_MAX_BODY_CHARS;

  return withImap(
    credential,
    async (client) => {
      const opened = await client.mailboxOpen(folder, { readOnly: true });
      const box = opened || client.mailbox || null;
      if (!box || box.uidValidity == null) {
        throw new Error(`Mailbox ${folder} did not report UIDVALIDITY.`);
      }
      const uidValidity = String(box.uidValidity);

      if (!cursor || cursor.uidValidity !== uidValidity) {
        const lastUid = await currentTipUid(client, box);
        return { cursor: { uidValidity, lastUid }, messages: [], hasMore: false };
      }

      if (
        box.exists === 0 ||
        (typeof box.uidNext === 'number' && box.uidNext > 0 && box.uidNext <= cursor.lastUid + 1)
      ) {
        return { cursor, messages: [], hasMore: false };
      }

      // RFC 3501 UID ranges N:* always include the highest existing UID even when <= N, so
      // filter strictly above cursor.lastUid.
      const found = ((await client.search({ uid: `${cursor.lastUid + 1}:*` }, { uid: true })) || [])
        .filter((uid) => uid > cursor.lastUid)
        .sort((a, b) => a - b);

      if (found.length === 0) {
        return { cursor, messages: [], hasMore: false };
      }

      const batchUids = found.slice(0, limit);
      const hasMore = found.length > batchUids.length;
      const messages: IncomingEmailMessage[] = [];
      // One at a time: fetchOne merges the rows of a message, and fetchAll can drop messages when
      // it retries a throttled fetch.
      for (const uid of batchUids) {
        const msg = await client.fetchOne(
          String(uid),
          { uid: true, envelope: true, internalDate: true, bodyStructure: true },
          { uid: true },
        );
        // A message that is gone has no row, or only that of an earlier flag update.
        if (!msg || (!msg.envelope && !msg.bodyStructure)) continue;
        const parts = messageParts(msg.bodyStructure);
        const bodyPart = parts.text ?? parts.html;
        let text = '';
        let truncated = false;
        if (bodyPart) {
          try {
            const buf = await downloadPart(client, uid, bodyPart, maxBodyBytes + 1);
            if (buf) {
              if (buf.length > maxBodyBytes) truncated = true;
              const raw = buf.subarray(0, maxBodyBytes).toString('utf8');
              text = parts.text ? raw : await htmlToText(raw);
            } else {
              truncated = true;
            }
          } catch (err) {
            if ((err as { code?: string }).code === 'ETHROTTLE') throw err;
            truncated = true;
          }
        }
        if (text.length > maxBodyChars) {
          text = text.slice(0, maxBodyChars);
          truncated = true;
        }
        const messageId = msg.envelope?.messageId?.trim() || null;
        messages.push({
          folder,
          uid,
          uidValidity,
          messageId,
          date: isoDate(msg.envelope?.date ?? msg.internalDate),
          from: formatAddresses(msg.envelope?.from)[0] ?? null,
          to: formatAddresses(msg.envelope?.to),
          cc: formatAddresses(msg.envelope?.cc),
          subject: msg.envelope?.subject ?? '',
          text,
          truncated,
          attachments: parts.attachments,
        });
      }

      const lastUid = batchUids[batchUids.length - 1]!;
      // Once the session is over a download answers nothing or fails like a refused one. A fetch
      // rejects then, so the bodies count only if the session outlived them.
      await client.fetchOne(String(lastUid), { uid: true }, { uid: true });

      return {
        cursor: { uidValidity, lastUid },
        messages,
        hasMore,
      };
    },
    options.timeoutMs,
  );
}

// Reads the current mailbox tip for a new email trigger, bounded by `timeoutMs`.
export async function readInboxCursor(
  credential: ToolConfig,
  options: { folder?: string; timeoutMs?: number } = {},
): Promise<MailboxCursor> {
  const timeoutMs = options.timeoutMs ?? 5_000;
  const pending = pollInbox(credential, null, { folder: options.folder, timeoutMs });
  // Prevent an unhandled rejection if the timeout wins before the IMAP attempt finishes.
  pending.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Timed out reading mailbox baseline')),
          timeoutMs,
        );
      }),
    ]);
    return result.cursor;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
