import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import account from '../../../../../messages/en/account.json';
import common from '../../../../../messages/en/common.json';
import AccountProfilePage from '../../AccountProfilePage';

function page(emailPassword: boolean) {
  const client = new QueryClient();
  client.setQueryData(qk.authConfig, { emailPassword });
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={{} as never}>
      <NextIntlClientProvider locale="en" messages={{ account, common }} timeZone="UTC">
        <QueryClientProvider client={client}>
          <AccountProfilePage />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}

describe('AccountProfilePage', () => {
  it('says the username signs in while the instance offers password sign-in', () => {
    assert.ok(page(true).includes(account.profile.detailsDescription));
  });

  it('does not say the username signs in while the instance refuses password sign-in', () => {
    const html = page(false);
    assert.ok(!html.includes(account.profile.detailsDescription));
    assert.ok(html.includes(account.profile.detailsDescriptionNoPassword));
  });
});
