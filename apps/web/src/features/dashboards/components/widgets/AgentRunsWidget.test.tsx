import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { qk } from '@/services/queryKeys';
import type { AgentRunFeedItem } from '@/lib/api/endpoints/analytics';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import dashboards from '../../../../../messages/en/dashboards.json';
import AgentRunsWidget from './AgentRunsWidget';

const source = { projectKey: 'MKT' };

function run(id: number, executionState: AgentRunFeedItem['executionState']): AgentRunFeedItem {
  return {
    id,
    projectId: 1,
    status: 'pending',
    executionState,
    trigger: 'manual',
    agentId: 1,
    agentName: 'helperbot',
    issueId: null,
    issueSequence: null,
    lastError: null,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

function markup(items: AgentRunFeedItem[]) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(qk.analytics(source, 'agent-runs', { status: null, limit: 20 }), items);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboards }}>
        <AgentRunsWidget
          source={source}
          project={{ project: { id: 1, key: 'MKT', ref: 'MKT' } } as unknown as ProjectDetail}
          config={{}}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

it('labels a pending run an agent works on as running, not queued', () => {
  const html = markup([run(2, 'running')]);
  assert.match(html, new RegExp(`>${dashboards.agentRuns.status.running}<`));
  assert.doesNotMatch(html, new RegExp(`>${dashboards.agentRuns.status.queued}<`));
});

it('labels a waiting pending run as queued', () => {
  const html = markup([run(1, 'queued')]);
  assert.match(html, new RegExp(`>${dashboards.agentRuns.status.queued}<`));
});
