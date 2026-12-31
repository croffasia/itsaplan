import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { LOCALES, type Locale } from '@/i18n/locales';
import { loadMessages } from '@/i18n/messages';
import { useProviderList } from './useProviderList';

// god's user list and user panel name each sign-in method, the instance's OIDC provider
// included, in god's language rather than by the id the account rows store.

function ProviderList({ ids }: { ids: string[] }) {
  return <>{useProviderList()(ids)}</>;
}

async function render(locale: Locale, ids: string[]) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={await loadMessages(locale)}>
      <ProviderList ids={ids} />
    </NextIntlClientProvider>,
  );
}

describe('useProviderList', () => {
  it('names password, OIDC and passkey sign-in', async () => {
    assert.equal(
      await render('en', ['credential', 'oidc', 'passkey']),
      'Password, OpenID Connect, Passkey',
    );
  });

  it('has a name for OIDC sign-in in every language', async () => {
    for (const locale of LOCALES) {
      assert.notEqual(await render(locale, ['oidc']), 'oidc', locale);
    }
  });
});
