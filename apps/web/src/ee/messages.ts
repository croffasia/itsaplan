import type { Locale } from '@/i18n/locales';
import type { MessageTree } from '@/i18n/messages';

// This edition's English. Another language falls back to it until it has its own.
export const cloudMessages = {
  zuna: {
    agentBudgets: {
      month: 'This calendar month, in UTC',
      noLimit: 'No limit',
      workspaceLimit: 'Limit for the whole workspace (USD)',
      none: 'No budgets for teams, projects or people.',
      deleted: 'Deleted',
      limit: 'Limit (USD)',
      limitPlaceholder: 'USD',
      target: 'Team, project or person',
      add: 'Add budget',
      remove: 'Remove budget',
      save: 'Save',
      saved: 'Budgets saved',
      ownerOnly: 'Only the workspace owner changes the budgets.',
      scope: { team: 'Team', project: 'Project', person: 'Person' },
    },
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
