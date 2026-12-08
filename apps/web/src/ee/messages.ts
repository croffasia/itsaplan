import type { Locale } from '@/i18n/locales';
import type { MessageTree } from '@/i18n/messages';

// This edition's English. Another language falls back to it until it has its own.
export const cloudMessages = {
  zuna: {
    newWorkspace: {
      title: 'New workspace',
      name: 'Name',
      nameRequired: 'Enter a name',
      submit: 'Create workspace',
    },
  },
};

export async function loadCloudMessages(_locale: Locale): Promise<MessageTree> {
  return {};
}
