import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { qk } from '@/services/queryKeys';
import type { AgentRunStats } from '@/lib/api/endpoints/analytics';
import dashboards from '../../../../../messages/en/dashboards.json';
import AgentHealthWidget from './AgentHealthWidget';

const source = { projectKey: 'MKT' };

function markup(stats: AgentRunStats) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(qk.analytics(source, 'agent-run-stats', { days: 30 }), stats);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboards }}>
        <AgentHealthWidget source={source} config={{}} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

it('counts the pending runs an agent works on as running, apart from the queued ones', () => {
  const html = markup({ total: 3, success: 1, failed: 0, pending: 2, queued: 1, running: 1 });
  assert.match(html, />1 running</);
  assert.match(html, />1 queued</);
  assert.doesNotMatch(html, /2 queued/);
});
