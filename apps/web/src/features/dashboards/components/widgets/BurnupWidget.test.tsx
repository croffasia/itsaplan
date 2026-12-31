import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { qk } from '@/services/queryKeys';
import type { Burnup } from '@/lib/api/endpoints/analytics';
import dashboards from '../../../../../messages/en/dashboards.json';
import common from '../../../../../messages/en/common.json';
import BurnupWidget from './BurnupWidget';

const source = { projectKey: 'TEST' };

// Five open issues and nothing closed in the window, so there is no forecast.
const stalled: Burnup = {
  days: [
    { date: '2026-01-29', scope: 5, started: 0, completed: 0 },
    { date: '2026-01-30', scope: 5, started: 0, completed: 0 },
  ],
  forecast: {
    windowDays: 28,
    velocityPerDay: 0,
    scopeGrowthPerDay: 0,
    remaining: 5,
    projectedScope: 5,
    projectedDate: null,
    optimisticDate: null,
    pessimisticDate: null,
  },
  targetDate: null,
};

describe('BurnupWidget', () => {
  it('reads the rate over the weeks the period holds and names those weeks', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    });
    client.setQueryData(
      qk.analytics(source, 'burnup', { days: 30, initiativeId: null, forecastWeeks: 4 }),
      stalled,
    );
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboards, common }}>
          <BurnupWidget source={source} config={{ days: 30, forecastWeeks: 8 }} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    client.clear();
    assert.ok(html.includes('No progress in the last 4 weeks'));
    assert.ok(!html.includes('8 weeks'));
  });
});
