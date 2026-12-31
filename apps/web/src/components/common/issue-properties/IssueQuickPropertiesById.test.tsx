import assert from 'node:assert/strict';
import { it } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { SyncProvider } from '@/context/syncContext';
import { qk } from '@/services/queryKeys';
import common from '../../../../messages/en/common.json';
import issue from '../../../../messages/en/issue.json';
import IssueQuickPropertiesById from './IssueQuickPropertiesById';

interface Args {
  right?: string;
  projectArchivedAt?: string | null;
  archivedAt?: string | null;
}

// How many of the fields open a list to change them.
function controls({ right = 'edit', projectArchivedAt = null, archivedAt = null }: Args = {}) {
  const client = new QueryClient();
  client.setQueryData(qk.project('ops.MKT'), {
    project: {
      ref: 'ops.MKT',
      archivedAt: projectArchivedAt,
      initiativesEnabled: false,
      cyclesEnabled: false,
      pointsEstimateEnabled: false,
      timeEstimateEnabled: false,
      timeLoggingEnabled: false,
    },
    viewer: { role: 'member', via: 'member', teamRole: null },
    permissions: { work_items: { read: true, [right]: true }, comments: { create: true } },
    columns: [],
    labels: [],
    assignees: [],
    issueTypes: [],
    labelGroups: [],
    customFields: [],
  });
  client.setQueryData(qk.issue(3), { id: 3, priority: 'high', labelIds: [], archivedAt });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
        <SyncProvider>
          <IssueQuickPropertiesById projectRef="ops.MKT" issueId={3} fallback="Not loaded" />
        </SyncProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  assert.match(html, /High/);
  return html.match(/aria-haspopup/g)?.length ?? 0;
}

it('takes the right to edit work items, whatever the right to comment', () => {
  assert.ok(controls() > 0);
  assert.equal(controls({ right: 'read' }), 0);
});

it('takes no edits of an archived issue or project', () => {
  assert.equal(controls({ archivedAt: '2026-01-01T00:00:00.000Z' }), 0);
  assert.equal(controls({ projectArchivedAt: '2026-01-01T00:00:00.000Z' }), 0);
});
