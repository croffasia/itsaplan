import type { ImapFlow, MessageAddressObject } from 'imapflow';
import MailComposer from 'nodemailer/lib/mail-composer';
import { z } from 'zod';
import type { CustomToolEntry, ToolConfig } from '../../types';
import {
  fetchMessage,
  folderInput,
  folderOf,
  formatAddresses,
  isMicrosoft,
  mailboxAddress,
  withImap,
  withSmtp,
  type MailNames,
} from './client';

interface Outgoing {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  references?: string[];
}

// Gmail and Microsoft 365 put a message sent over SMTP into Sent themselves. A failure
// here is reported, not thrown: the message is already out, and a retry would send it twice.
async function saveToSent(credential: ToolConfig, client: ImapFlow, raw: Buffer): Promise<boolean> {
  if (isMicrosoft(credential) || client.capabilities.has('X-GM-EXT-1')) return true;
  try {
    const sent = (await client.list()).find((box) => box.specialUse === '\\Sent');
    return sent ? Boolean(await client.append(sent.path, raw, ['\\Seen'])) : false;
  } catch {
    return false;
  }
}

// Sends from the mailbox's own address. Bcc recipients are in the envelope only, so no
// other recipient sees them; the copy in Sent keeps its Bcc header, as a mail client's does.
async function sendMessage(credential: ToolConfig, client: ImapFlow, mail: Outgoing) {
  const message = new MailComposer({ ...mail, from: mailboxAddress(credential) }).compile();
  const raw = await message.build();
  const info = await withSmtp(credential, (transport) =>
    transport.sendMail({ envelope: message.getEnvelope(), raw }),
  );
  const rejected = (info.rejected ?? []).map(String);
  message.keepBcc = true;
  return {
    sent: true,
    messageId: message.messageId(),
    ...(rejected.length ? { rejected } : {}),
    savedToSent: await saveToSent(credential, client, await message.build()),
  };
}

const addressList = z
  .array(z.string().min(1))
  .describe('Addresses, such as "ann@example.com" or "Ann Lee <ann@example.com>".');

const SENT_NOTE =
  'Returns the Message-ID and savedToSent, false when no copy could be put into the Sent folder. rejected lists the recipients the server refused.';

export const sendTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_send`,
  effect: 'send',
  group: 'Sending',
  label: `${names.label} Send`,
  description: `Send a new plain-text email from the mailbox. To answer a message, use ${names.prefix}_reply so the answer stays in its thread. ${SENT_NOTE}`,
  inputSchema: z.object({
    to: addressList.min(1),
    cc: addressList.optional(),
    bcc: addressList.optional().describe('Hidden recipients. No other recipient sees them.'),
    subject: z.string().min(1),
    text: z.string().min(1).describe('The message, in plain text.'),
  }),
  execute: (credential, input) =>
    withImap(credential, (client) =>
      sendMessage(credential, client, {
        to: input.to as string[],
        cc: input.cc as string[] | undefined,
        bcc: input.bcc as string[] | undefined,
        subject: String(input.subject),
        text: String(input.text),
      }),
    ),
});

function addresses(list: MessageAddressObject[] | undefined): MessageAddressObject[] {
  return (list ?? []).filter((a) => a.address);
}

export const replyTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_reply`,
  effect: 'send',
  group: 'Sending',
  label: `${names.label} Reply`,
  description: `Reply to a message in plain text. The reply goes to the Reply-To address, else the sender, and stays in the message's thread; the message is marked as answered. ${SENT_NOTE}`,
  inputSchema: z.object({
    folder: folderInput(names),
    uid: z
      .number()
      .int()
      .positive()
      .describe(`Uid of the message to reply to, from ${names.prefix}_search.`),
    text: z.string().min(1).describe('The reply, in plain text.'),
    all: z
      .boolean()
      .optional()
      .describe('true: also send to every other recipient of the message, in Cc.'),
    cc: addressList.optional().describe('More recipients to add in Cc.'),
  }),
  execute: (credential, input) => {
    const folder = folderOf(input);
    const uid = Number(input.uid);
    const self = mailboxAddress(credential).toLowerCase();
    return withImap(credential, async (client) => {
      await client.mailboxOpen(folder);
      const original = await fetchMessage(client, folder, uid, {
        envelope: true,
        headers: ['references'],
      });
      const envelope = original.envelope ?? {};
      const replyTo = addresses(envelope.replyTo);
      const to = replyTo.length ? replyTo : addresses(envelope.from);
      const others: MessageAddressObject[] = [];
      if (input.all) {
        const taken = new Set([self, ...to.map((a) => a.address!.toLowerCase())]);
        for (const recipient of addresses([...(envelope.to ?? []), ...(envelope.cc ?? [])])) {
          const key = recipient.address!.toLowerCase();
          if (taken.has(key)) continue;
          taken.add(key);
          others.push(recipient);
        }
      }
      const subject = envelope.subject ?? '';
      const references: string[] = original.headers?.toString().match(/<[^<>\s]+>/g) ?? [];
      if (envelope.messageId) references.push(envelope.messageId);

      const result = await sendMessage(credential, client, {
        to: formatAddresses(to),
        cc: [...formatAddresses(others), ...((input.cc as string[] | undefined) ?? [])],
        subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
        text: String(input.text),
        inReplyTo: envelope.messageId,
        references,
      });
      await client.messageFlagsAdd(String(uid), ['\\Answered'], { uid: true }).catch(() => {});
      return { ...result, to: formatAddresses(to), cc: formatAddresses(others) };
    });
  },
});
