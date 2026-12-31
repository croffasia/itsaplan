import type { FetchMessageObject, SearchObject } from 'imapflow';
import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { folderInput, folderOf, formatAddresses, withImap, type MailNames } from './client';

function isoDate(value: Date | string | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function parseDate(value: unknown, name: string): Date | undefined {
  if (value === undefined) return undefined;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ${name}: "${value}". Use a date like "2026-06-14".`);
  }
  return date;
}

export function messageSummary(message: FetchMessageObject) {
  return {
    uid: message.uid,
    date: isoDate(message.envelope?.date ?? message.internalDate),
    from: formatAddresses(message.envelope?.from)[0],
    to: formatAddresses(message.envelope?.to),
    subject: message.envelope?.subject ?? '',
    unread: !message.flags?.has('\\Seen'),
    flagged: Boolean(message.flags?.has('\\Flagged')),
  };
}

export const searchTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_search`,
  group: 'Reading',
  label: `${names.label} Search`,
  description: `Find messages in a folder of the mailbox, newest first. Every given condition must match; with none, returns the latest messages. Returns each message uid, date, sender, recipients, subject and whether it is unread or flagged. Read a message with ${names.prefix}_read.`,
  inputSchema: z.object({
    folder: folderInput(names),
    from: z.string().optional().describe('Text in the sender address or name.'),
    to: z.string().optional().describe('Text in a recipient address or name (To, Cc or Bcc).'),
    subject: z.string().optional().describe('Text in the subject.'),
    text: z.string().optional().describe('Text anywhere in the headers or the body.'),
    since: z.string().optional().describe('Received on or after this date, such as "2026-06-14".'),
    before: z.string().optional().describe('Received before this date, such as "2026-06-14".'),
    unread: z.boolean().optional().describe('true: only unread messages. false: only read ones.'),
    flagged: z.boolean().optional().describe('true: only flagged messages.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('How many messages to return, 1-100 (default 20).'),
  }),
  execute: (credential, input) => {
    const query: SearchObject = {};
    for (const key of ['from', 'subject', 'text'] as const) {
      if (input[key]) query[key] = String(input[key]);
    }
    // IMAP's TO matches only the To header; a copy in Sent also keeps its Bcc.
    if (input.to) {
      const to = String(input.to);
      query.or = [{ to }, { cc: to }, { bcc: to }];
    }
    const since = parseDate(input.since, 'since');
    const before = parseDate(input.before, 'before');
    if (since) query.since = since;
    if (before) query.before = before;
    if (input.unread !== undefined) query.seen = !input.unread;
    if (input.flagged !== undefined) query.flagged = Boolean(input.flagged);
    if (!Object.keys(query).length) query.all = true;
    const folder = folderOf(input);

    return withImap(credential, async (client) => {
      await client.mailboxOpen(folder, { readOnly: true });
      const uids = (await client.search(query, { uid: true })) || [];
      const page = uids.sort((a, b) => b - a).slice(0, Number(input.limit ?? 20));
      const messages = page.length
        ? await client.fetchAll(page, { uid: true, envelope: true, flags: true }, { uid: true })
        : [];
      return {
        folder,
        total: uids.length,
        messages: messages.sort((a, b) => b.uid - a.uid).map(messageSummary),
      };
    });
  },
});
