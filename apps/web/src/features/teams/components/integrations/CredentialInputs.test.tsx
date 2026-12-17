import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { IntegrationCredential, IntegrationMeta } from '@/lib/api/endpoints/integrations';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';
import type { CredentialFormState } from '../../hooks/useCredentialForm';
import { CredentialInputs } from './CredentialInputs';

// The fields without a group come first; a group is a section of its own, open only when a
// field of it is required or holds a value.

const service: IntegrationMeta = {
  key: 'service',
  label: 'Service',
  kind: 'tool',
  credentialSchema: [
    { key: 'address', label: 'Address', type: 'url', required: true },
    { key: 'proxyKey', label: 'Proxy key', type: 'secret', required: false, group: 'Proxy' },
    { key: 'region', label: 'Region', type: 'string', required: false, group: 'Advanced' },
  ],
  tools: [],
};

function markup(values: Record<string, string>, existing: IntegrationCredential | null = null) {
  const form = {
    values,
    label: '',
    check: null,
    setField: () => {},
    setLabel: () => {},
  } as unknown as CredentialFormState;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
      <CredentialInputs meta={service} existing={existing} form={form} />
    </NextIntlClientProvider>,
  );
}

it('lists the fields without a group and keeps an empty group closed', () => {
  const html = markup({ address: '', proxyKey: '', region: '' });
  assert.match(html, /Address/);
  assert.match(html, /Proxy/);
  assert.match(html, /Advanced/);
  assert.doesNotMatch(html, /Proxy key/);
  assert.doesNotMatch(html, /Region/);
});

it('opens a group with a typed value or a stored secret', () => {
  assert.match(markup({ address: '', proxyKey: '', region: 'eu' }), /Region/);

  const stored = {
    id: 1,
    teamId: 1,
    integrationKey: 'service',
    label: null,
    redacted: { address: 'https://api.example.com', proxyKey: '••••abcd' },
    createdAt: '2026-11-29T00:00:00.000Z',
  };
  const html = markup({ address: 'https://api.example.com', proxyKey: '', region: '' }, stored);
  assert.match(html, /Proxy key/);
  assert.doesNotMatch(html, /Region/);
});
