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

it('serializes header fields on create and keeps or clears stored headers on edit', () => {
  const mcpSchema: ConfigField[] = [
    { key: 'url', label: 'Server URL', type: 'url', required: true },
    { key: 'headers', label: 'Headers', type: 'headers', required: false },
  ];
  assert.deepEqual(
    credentialBody(
      mcpSchema,
      {
        url: ' https://mcp.example.com ',
        headers: [{ name: ' Authorization ', value: 'Bearer abc' }],
      },
      null,
    ),
    {
      url: 'https://mcp.example.com',
      headers: { Authorization: 'Bearer abc' },
    },
  );
  assert.deepEqual(
    credentialBody(mcpSchema, { url: 'https://mcp.example.com', headers: [] }, null),
    { url: 'https://mcp.example.com' },
  );

  const storedMcp = {
    id: 2,
    teamId: 1,
    integrationKey: 'mcp_server',
    label: 'Datadog',
    redacted: { url: 'https://mcp.example.com', headers: ['Authorization'] },
    createdAt: '2026-12-01T00:00:00.000Z',
  } satisfies IntegrationCredential;

  assert.deepEqual(
    credentialBody(
      mcpSchema,
      {
        url: 'https://mcp.example.com',
        headers: [{ name: 'Authorization', value: '', stored: true }],
      },
      storedMcp,
    ),
    {
      url: 'https://mcp.example.com',
      headers: { Authorization: '' },
    },
  );

  assert.deepEqual(
    credentialBody(mcpSchema, { url: 'https://mcp.example.com', headers: [] }, storedMcp),
    {
      url: 'https://mcp.example.com',
      headers: {},
    },
  );
});
