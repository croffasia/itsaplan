import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { folderInput, folderOf, withImap, type MailNames } from './client';

function uidsInput(names: MailNames) {
  return z
    .array(z.number().int().positive())
    .min(1)
    .describe(`Message uids from ${names.prefix}_search. A uid is valid only in its folder.`);
}

export const markTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_mark`,
  effect: 'write',
  group: 'Organizing',
  label: `${names.label} Mark`,
  description: 'Mark messages as read or unread, flagged or not flagged.',
  inputSchema: z.object({
    folder: folderInput(names),
    uids: uidsInput(names),
    read: z.boolean().optional().describe('true: mark as read. false: mark as unread.'),
    flagged: z.boolean().optional().describe('true: flag. false: remove the flag.'),
  }),
  execute: (credential, input) => {
    if (input.read === undefined && input.flagged === undefined) {
      throw new Error('Give read, flagged or both.');
    }
    const folder = folderOf(input);
    const uids = input.uids as number[];
    return withImap(credential, async (client) => {
      await client.mailboxOpen(folder);
      const set = (flag: string, on: unknown) =>
        on
          ? client.messageFlagsAdd(uids, [flag], { uid: true })
          : client.messageFlagsRemove(uids, [flag], { uid: true });
      if (input.read !== undefined) await set('\\Seen', input.read);
      if (input.flagged !== undefined) await set('\\Flagged', input.flagged);
      return { folder, uids, read: input.read, flagged: input.flagged };
    });
  },
});

export const moveTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_move`,
  effect: 'write',
  group: 'Organizing',
  label: `${names.label} Move`,
  description: `Move messages to another folder. To delete messages, move them to the folder whose role is trash in ${names.prefix}_list_folders.`,
  inputSchema: z.object({
    folder: folderInput(names),
    uids: uidsInput(names),
    to: z
      .string()
      .min(1)
      .describe(`Path of the folder to move to, from ${names.prefix}_list_folders.`),
  }),
  execute: (credential, input) => {
    const folder = folderOf(input);
    const to = String(input.to);
    return withImap(credential, async (client) => {
      await client.mailboxOpen(folder);
      const moved = await client.messageMove(input.uids as number[], to, { uid: true });
      if (!moved) throw new Error(`None of these uids is in ${folder}.`);
      return { from: folder, to, uids: input.uids };
    });
  },
});
