import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { qk } from '@/services/queryKeys';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import dashboards from '../../../../../messages/en/dashboards.json';
import common from '../../../../../messages/en/common.json';
import BurnupWidget from './BurnupWidget';

const source = { projectKey: 'TEST' };

function markupAfterError(config: WidgetConfig) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const params = {
    days: config.days ?? 90,
    initiativeId: config.initiativeId ?? null,
    forecastWeeks: config.forecastWeeks ?? 4,
  };
  const key = qk.analytics(source, 'burnup', params);
  client.setQueryData(key, null);
  client
    .getQueryCache()
    .find({ queryKey: key })!
    .setState({ status: 'error', error: new Error('Initiative not found') });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboards, common }}>
        <BurnupWidget source={source} config={config} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

describe('BurnupWidget', () => {
  it('says the initiative is gone or out of reach when the API refuses it', () => {
    const html = markupAfterError({ initiativeId: 7 });
    assert.ok(html.includes(dashboards.initiative.unavailable));
    assert.ok(!html.includes(dashboards.burnup.empty));
  });

  it('says the data could not be loaded when the whole-project burnup fails', () => {
    const html = markupAfterError({});
    assert.ok(html.includes(dashboards.loadFailed));
    assert.ok(!html.includes(dashboards.burnup.empty));
  });
});
