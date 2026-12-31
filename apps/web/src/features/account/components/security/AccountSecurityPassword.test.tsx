import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import account from '../../../../../messages/en/account.json';
import auth from '../../../../../messages/en/auth.json';
import common from '../../../../../messages/en/common.json';
import AccountSecurityPage from '../../AccountSecurityPage';

function page(emailPassword: boolean, providers: string[]) {
  const client = new QueryClient();
  client.setQueryData(qk.authConfig, { emailPassword, magicLink: false });
  client.setQueryData(
    qk.linkedAccounts,
    providers.map((providerId, index) => ({ id: String(index), providerId, accountId: 'a' })),
  );
  client.setQueryData(qk.passkeys, []);
  client.setQueryData(qk.connectedApps, []);
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={{} as never}>
      <NextIntlClientProvider locale="en" messages={{ account, auth, common }} timeZone="UTC">
        <QueryClientProvider client={client}>
          <AccountSecurityPage />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}

describe('AccountSecurityPage', () => {
  it('offers a password change to an account with a password', () => {
    assert.ok(page(true, ['credential']).includes(account.security.changePassword));
  });

  it('offers no password change while the instance refuses password sign-in', () => {
    const html = page(false, ['credential', 'oidc']);
    assert.ok(!html.includes(account.security.changePassword));
    assert.ok(!html.includes(account.security.passwordDescription));
  });

  it('offers no password change to an account without a password', () => {
    assert.ok(!page(true, ['google']).includes(account.security.changePassword));
  });
});
