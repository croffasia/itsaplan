import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { LOCALES } from '@/i18n/locales';
import { useProviderList } from './useProviderList';

// god's user list and user panel name each sign-in method, the instance's OIDC provider
// included, in god's language rather than by the id the account rows store.

function ProviderList({ ids }: { ids: string[] }) {
  return <>{useProviderList()(ids)}</>;
}

const messagesDir = new URL('../../../../messages/', import.meta.url);

// Each language's own file, without the English fallback of loadMessages.
function render(locale: string, ids: string[]) {
  const god = JSON.parse(readFileSync(new URL(`${locale}/god.json`, messagesDir), 'utf8'));
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{ god }}>
      <ProviderList ids={ids} />
    </NextIntlClientProvider>,
  );
}

describe('useProviderList', () => {
  it('names password, OIDC and passkey sign-in', () => {
    assert.equal(
      render('en', ['credential', 'oidc', 'passkey']),
      'Password, OpenID Connect, Passkey',
    );
  });

  it('has a name for OIDC sign-in in every language', () => {
    for (const locale of LOCALES) {
      assert.notEqual(render(locale, ['oidc']), 'oidc', locale);
    }
  });
});
