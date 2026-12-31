import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { loadMessages } from '@/i18n/messages';
import { setDisplayLocale } from '@/utils/dates';
import AccountSecurityPasskeyItem from './AccountSecurityPasskeyItem';

describe('passkey row', () => {
  it("says when the passkey was added in the reader's language", async () => {
    const messages = await loadMessages('es-ES');
    setDisplayLocale('es-ES');
    try {
      const html = renderToStaticMarkup(
        <NextIntlClientProvider locale="es-ES" timeZone="UTC" messages={messages}>
          <AccountSecurityPasskeyItem
            passkey={{ id: 'p1', name: 'Laptop', createdAt: '2026-03-04T10:00:00.000Z' }}
            onDelete={() => {}}
          />
        </NextIntlClientProvider>,
      );
      assert.ok(html.includes('Añadido el'), html);
      assert.ok(!html.includes('Added'), html);
    } finally {
      setDisplayLocale(DEFAULT_LOCALE);
    }
  });
});
