import type { Locale } from '@/i18n/locales';
import type { MessageTree } from '@/i18n/messages';

// This edition's English. Another language falls back to it until it has its own.
export const cloudMessages = {
  zuna: {
    agentAnalytics: {
      empty: 'Nothing in this period',
      deleted: 'Deleted',
      runs: '{count, plural, one {# run} other {# runs}}',
      calls: '{count, plural, one {# call} other {# calls}}',
      callsFailed: '{calls} calls, {failed} failed',
      trigger: {
        chat: 'Chat',
        mention: 'Mention',
        delegation: 'Delegation',
        field: 'Custom field',
        schedule: 'Schedule',
        manual: 'Manual',
        status: 'Status change',
        event: 'Event',
        api: 'API',
      },
    },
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
