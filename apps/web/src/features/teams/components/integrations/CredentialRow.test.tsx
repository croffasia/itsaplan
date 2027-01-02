import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import teams from '../../../../../messages/en/teams.json';
import { CredentialRow } from './CredentialRow';

it('hides the stored wait preference when the instance omits its field', () => {
  const field = {
    key: 'waitForFirstToken',
    label: 'Wait for output',
    type: 'boolean' as const,
    required: false,
  };
  function row(enabled: boolean) {
    return renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={{ teams }} timeZone="UTC">
        <CredentialRow
          credential={{
            id: 1,
            teamId: 2,
            integrationKey: 'openai-compatible',
            label: null,
            redacted: { apiKey: 'masked', waitForFirstToken: true },
            createdAt: '2026-12-01',
          }}
          integration={{ label: 'Custom', kind: 'llm', credentialSchema: enabled ? [field] : [] }}
          canEdit={false}
          canDelete={false}
          onEdit={() => {}}
          onDelete={() => {}}
        />
      </NextIntlClientProvider>,
    );
  }
  assert.match(row(true), /Wait for output/);
  const hidden = row(false);
  assert.doesNotMatch(hidden, /waitForFirstToken|Wait for output/);
  assert.match(hidden, /masked/);
});

it('renders redacted header names as comma-separated list and shows refresh action', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ teams }} timeZone="UTC">
      <CredentialRow
        credential={{
          id: 5,
          teamId: 2,
          integrationKey: 'mcp_server',
          label: 'Datadog',
          redacted: {
            url: 'https://mcp.datadog.example.com',
            headers: ['Authorization', 'X-Api-Key'],
          },
          createdAt: '2026-12-01',
        }}
        integration={{
          label: 'Custom MCP server',
          kind: 'tool',
          credentialSchema: [
            { key: 'url', label: 'Server URL', type: 'url', required: true },
            { key: 'headers', label: 'Headers', type: 'headers', required: false },
          ],
        }}
        canEdit
        canDelete
        onEdit={() => {}}
        onDelete={() => {}}
        onRefresh={() => {}}
      />
    </NextIntlClientProvider>,
  );
  assert.match(html, /Authorization, X-Api-Key/);
  assert.match(html, /Refresh tools/);
});
