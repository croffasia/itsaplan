import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { ConfigField, IntegrationCredential } from '@/lib/api/endpoints/integrations';
import { credentialBody } from './useCredentialForm';

const schema: ConfigField[] = [
  { key: 'password', label: 'Password', type: 'secret', required: true },
  { key: 'smtpHost', label: 'SMTP server', type: 'url', required: false },
  { key: 'smtpPort', label: 'SMTP port', type: 'number', required: false },
];

const stored = {
  id: 1,
  teamId: 1,
  integrationKey: 'email',
  label: null,
  redacted: { password: '••••abcd', smtpHost: 'smtp.example.com' },
  createdAt: '2026-11-29T00:00:00.000Z',
} satisfies IntegrationCredential;

it('sends what is typed and leaves out blanks on create', () => {
  assert.deepEqual(credentialBody(schema, { password: ' pw ', smtpHost: '', smtpPort: '' }, null), {
    password: 'pw',
  });
});

it('clears an emptied stored field on edit and keeps a blank secret', () => {
  assert.deepEqual(credentialBody(schema, { password: '', smtpHost: '', smtpPort: '' }, stored), {
    smtpHost: '',
  });
});
