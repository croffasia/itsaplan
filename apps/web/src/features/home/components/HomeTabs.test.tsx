import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, it } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as cloud from '@/cloud';
import * as auth from '@/lib/auth-client';
import { qk } from '@/services/queryKeys';
import type { HomeTab, HomeTabProps } from '@/utils/homeTabs';
import common from '../../../../messages/en/common.json';
import home from '../../../../messages/en/home.json';
import nav from '../../../../messages/en/nav.json';
import { homeDates } from '../utils/homeDue';
import HomeTabs from './HomeTabs';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn(
    target: object,
    method: string,
  ): {
    mockImplementation(implementation: (core: HomeTab[]) => unknown): void;
    mockRestore(): void;
  };
};

const dates = homeDates('2026-12-31');
const approvals: HomeTab = {
  id: 'approvals',
  label: 'Approvals',
  count: 2,
  Component: ({ projectIds }: HomeTabProps) => <p>Approvals of {projectIds?.join()}</p>,
};

function render() {
  const client = new QueryClient();
  client.setQueryData(qk.homeCounts([7], dates.weekEnd, dates.cycleEnd.to), {
    forYou: 0,
    myIssues: 0,
    invites: 1,
  });
  client.setQueryData(qk.awaitingInitiatives(0, dates.weekEnd), []);
  return renderToStaticMarkup(
    <PathnameContext.Provider value="/acme">
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, home, nav }} timeZone="UTC">
          <HomeTabs
            user={{ id: 'u1', email: 'ann@example.com', emailVerified: true }}
            projectIds={[7]}
            refs={new Map()}
            dates={dates}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PathnameContext.Provider>,
  );
}

describe('HomeTabs with the tabs of an edition', () => {
  const session = spyOn(auth, 'useSession');
  const tabs = spyOn(cloud, 'useHomeTabs');
  before(() => session.mockImplementation(() => ({ data: null, isPending: false })));
  after(() => {
    session.mockRestore();
    tabs.mockRestore();
  });

  it('opens on an added tab when it is the first that holds something', () => {
    tabs.mockImplementation((core) => ({ tabs: [approvals, ...core], pending: false }));
    const shown = render();
    assert.ok(shown.includes('Approvals of 7'));
    assert.ok(shown.includes('For you'));
  });

  it('opens none while the edition is pending', () => {
    tabs.mockImplementation((core) => ({ tabs: [approvals, ...core], pending: true }));
    const shown = render();
    assert.ok(!shown.includes('Approvals of 7'));
    assert.ok(!shown.includes('aria-selected="true"'));
  });

  it('shows nothing when the edition returns no tabs', () => {
    tabs.mockImplementation(() => ({ tabs: [], pending: false }));
    assert.equal(render(), '');
  });
});
