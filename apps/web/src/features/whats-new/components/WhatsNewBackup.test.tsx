import assert from 'node:assert/strict';
import { it } from 'node:test';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import whatsNew from '../../../../messages/en/whatsNew.json';
import WhatsNewBackup from './WhatsNewBackup';

it('reads the dump from the migration volume in Compose or the API pod on Helm', () => {
  const backup = {
    path: '/backups/itsaplan-test.dump',
    sizeBytes: 1024,
    migrations: ['0120_example'],
    createdAt: '2026-01-01T00:00:00Z',
    expiresAt: '2026-02-01T00:00:00Z',
  };
  const html = renderToStaticMarkup(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ whatsNew, common: { copy: 'Copy' } }}
    >
      <WhatsNewBackup backup={backup} />
    </NextIntlClientProvider>,
  );
  assert.match(html, /--entrypoint cat migrate/);
  assert.match(html, /docker compose exec -T postgres sh -c/);
  assert.match(html, /kubectl exec .*?-c api -- cat/);
  assert.match(html, /kubectl exec -i .*?-c postgresql -- sh -c/);
  assert.doesNotMatch(html, /docker compose cp api:/);
  assert.equal(html.match(/<code /g)?.length, 4);
});
