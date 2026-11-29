import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { withImap, type MailNames } from './client';

export const listFoldersTool = (names: MailNames): CustomToolEntry => ({
  key: `${names.prefix}_list_folders`,
  group: 'Reading',
  label: `${names.label} List Folders`,
  description:
    'List the folders of the mailbox. role names a folder the server marks as inbox, sent, drafts, trash, junk, archive or all.',
  inputSchema: z.object({}),
  execute: (credential) =>
    withImap(credential, async (client) => ({
      folders: (await client.list())
        .filter((box) => !box.flags.has('\\Noselect'))
        .map((box) => ({
          path: box.path,
          ...(box.specialUse ? { role: box.specialUse.slice(1).toLowerCase() } : {}),
        })),
    })),
});
