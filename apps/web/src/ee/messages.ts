import type { Locale } from '@/i18n/locales';
import type { MessageTree } from '@/i18n/messages';

// This edition's English. Another language falls back to it until it has its own.
export const cloudMessages = {
  zuna: {
    dashboard: {
      runs: 'Runs',
      failed: 'Failed',
      runCount: '{count, plural, one {# run} other {# runs}}',
      logged: 'Logged',
      people: 'People',
      created: 'Created',
      closed: 'Completed',
      changeCount: '{count, plural, one {# change} other {# changes}}',
      empty: 'Nothing yet.',
      window: 'Runs, time and changes cover the last 30 days.',
    },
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
