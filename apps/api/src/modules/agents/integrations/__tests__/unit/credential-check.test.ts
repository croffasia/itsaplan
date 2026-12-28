import { afterEach, describe, expect, it } from 'bun:test';
import { setExtraIntegrations, type Integration } from '@repo/agent-tools';
import { askService } from '../../credential-check';
import { setPublicModelsOnly } from '../../model-address';

// A service an extension adds, with the check it brings or none.
const service = (verify?: Integration['verify']): Integration => ({
  key: 'svc_bearer',
  label: 'Service',
  kind: 'service',
  credentialSchema: [],
  tools: [],
  verify,
});

describe('askService', () => {
  afterEach(() => setExtraIntegrations());

  it('checks a service an extension adds with its own verify, not as an AI provider', async () => {
    setExtraIntegrations([service(async () => 'valid')]);
    expect(await askService('svc_bearer', { baseUrl: 'https://svc.test' })).toBe('valid');
  });

  it('cannot check a service that brings no verify', async () => {
    setExtraIntegrations([service()]);
    expect(await askService('svc_bearer', { baseUrl: 'https://svc.test' })).toBe('unknown');
  });

  it('asks no model on a trusted private host once models must be public', async () => {
    const trusted = process.env.SSRF_ALLOWED_HOSTS;
    process.env.SSRF_ALLOWED_HOSTS = 'localhost';
    const ask = () => askService('openai-compatible', { baseUrl: 'https://localhost:1/v1' });
    try {
      expect(await ask()).toBe('unavailable');
      setPublicModelsOnly(true);
      expect(await ask()).toBe('unknown');
    } finally {
      setPublicModelsOnly(false);
      if (trusted === undefined) delete process.env.SSRF_ALLOWED_HOSTS;
      else process.env.SSRF_ALLOWED_HOSTS = trusted;
    }
  });
});
