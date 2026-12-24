import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NotificationSettings } from '@/lib/api/endpoints/notificationSettings';
import { providerOf } from './useEmailForm';

const settings = ({ system = false, smtp = false, resend = false, host = '', hasApiKey = false }) =>
  ({
    system: { enabled: system },
    smtp: { enabled: smtp, host },
    resend: { enabled: resend, hasApiKey },
  }) as NotificationSettings;

describe('providerOf', () => {
  it('is the provider that sends', () => {
    assert.equal(providerOf(settings({ system: true, host: 'smtp.example.com' })), 'system');
    assert.equal(providerOf(settings({ smtp: true, hasApiKey: true })), 'smtp');
    assert.equal(providerOf(settings({ resend: true, host: 'smtp.example.com' })), 'resend');
  });

  it('is the one that was set up while email is off', () => {
    assert.equal(providerOf(settings({ host: 'smtp.example.com' })), 'smtp');
    assert.equal(providerOf(settings({ hasApiKey: true })), 'resend');
    assert.equal(providerOf(settings({})), 'system');
  });
});
