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
