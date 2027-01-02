import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as cloud from '@/cloud';
import { SyncProvider } from '@/context/syncContext';
import * as auth from '@/lib/auth-client';
import discussions from '../../../../messages/en/discussions.json';
import home from '../../../../messages/en/home.json';
import HomeAside from './HomeAside';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn(
    target: object,
    method: string,
  ): { mockReturnValue(value: unknown): { mockRestore(): void } };
};

it('shows nothing when the edition returns no side tabs', () => {
  const session = spyOn(auth, 'useSession').mockReturnValue({ data: null, isPending: false });
  const tabs = spyOn(cloud, 'useHomeAsideTabs').mockReturnValue([]);
  try {
    const shown = renderToStaticMarkup(
      <PathnameContext.Provider value="/acme">
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="en" messages={{ discussions, home }} timeZone="UTC">
            <SyncProvider>
              <HomeAside userId="u1" projectIds={[7]} paths={new Map()} />
            </SyncProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </PathnameContext.Provider>,
    );
    assert.equal(shown, '');
  } finally {
    tabs.mockRestore();
    session.mockRestore();
  }
});
